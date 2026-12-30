//! Screen sync: turns a captured frame into one color per zone of the strip.

use std::time::Duration;

use serde::{Deserialize, Serialize};

/// Red, green and blue.
pub type Color = (u8, u8, u8);

/// Most zones one packet to the strip can hold: `SetSectionLed` takes 5 bytes per
/// zone (`[start, r, g, b, end]`) and a 64-byte packet has 58 bytes free (5 header,
/// 1 checksum), so at most 11. Stay under that.
pub const MAX_ZONES: usize = 10;

/// Default capture/push rate, and the ceiling the slider allows. The loop
/// self-limits if a frame takes longer than the budget, so a high ceiling is
/// safe — it just won't be reached when capture is the bottleneck.
const DEFAULT_FPS: u32 = 30;
const MIN_FPS: u32 = 1;
const MAX_FPS: u32 = 60;

/// Default overall strip level (0..1).
const DEFAULT_BRIGHTNESS: f64 = 0.6;

/// Default saturation boost (1.0 = untouched, higher = punchier hue).
const DEFAULT_SATURATION: f64 = 1.5;

/// Default zone count — multi-zone out of the box. One zone reproduces the old
/// single-color behavior.
const DEFAULT_ZONES: usize = 5;

/// Default warmth, now a *strength* dial on the calibration below: 1.0 applies
/// the measured correction exactly, 0 passes color through raw, up to
/// [`WARMTH_MAX`] overcorrects. The strip's green and blue dies are
/// over-bright, so an RGB strip with no white LED skews cold; the per-channel
/// calibration neutralizes that. Calibrated by eye for this strip — see
/// [`apply_warmth`].
const DEFAULT_WARMTH: f64 = 1.0;

/// Warmth ceiling. Allows pushing past the calibrated point for a deliberately
/// warm look (or to chase neutral if the calibration drifts).
const WARMTH_MAX: f64 = 2.0;

// ── White-balance calibration ───────────────────────────────────────────────
//
// The over-bright green and blue dies are attenuated toward red, but *only* in
// proportion to the other channels present — a lone primary (pure green, pure
// blue) needs no correction and stays vivid, while mixes (white, yellow, cyan,
// magenta) do. So each channel's removal is a bilinear function of the two
// channels accompanying it, fit to per-color targets measured against the strip
// at warmth 1.0:
//
//   white (255,172,89)  yellow (255,82,0)  cyan (0,163,140)  magenta (255,0,140)
//   green (0,255,0)     blue (0,0,255)     red (255,0,0)
//
// Green removal as a function of (red, blue); blue removal as a function of
// (red, green); red is never touched. The negative cross term reflects that two
// companions together remove less than the sum of each alone (an aesthetic of
// the measured targets, not just physics).
const GREEN_REMOVE_FROM_RED: f64 = 0.68;
const GREEN_REMOVE_FROM_BLUE: f64 = 0.36;
const GREEN_REMOVE_CROSS: f64 = 0.71;
const BLUE_REMOVE_FROM_RED: f64 = 0.45;
const BLUE_REMOVE_FROM_GREEN: f64 = 0.45;
const BLUE_REMOVE_CROSS: f64 = 0.25;

/// Brightest-channel value (0..255) below which a zone is treated as black and
/// emitted as off. Saturation-weighting is value-independent, so faint blue
/// noise/dither in dark content (`(0,0,3)`-style pixels read as "fully saturated
/// blue") dominates an otherwise-black zone; and dark grey UI chrome averages to
/// a dim equal-RGB that the strip renders as a washed white. Both make a "black"
/// screen glow. Snapping genuinely dark zones to off kills that — still well
/// below any intentionally dim-but-colored content.
const BLACK_FLOOR: f64 = 16.0;

/// Whether the user wants screen sync, also after a restart. It stays on when the
/// strip is only unplugged.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct SyncSwitch {
    pub on: bool,
}

/// Screen-sync tuning, persisted so it survives restarts. Units match the
/// loop's internal ones: `brightness` and `warmth`/`saturation` are factors
/// (not percentages), `zones`/`fps` are counts.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AmbientSettings {
    pub brightness: f64,
    pub saturation: f64,
    pub warmth: f64,
    pub zones: usize,
    pub fps: u32,
}

impl Default for AmbientSettings {
    fn default() -> Self {
        Self {
            brightness: DEFAULT_BRIGHTNESS,
            saturation: DEFAULT_SATURATION,
            warmth: DEFAULT_WARMTH,
            zones: DEFAULT_ZONES,
            fps: DEFAULT_FPS,
        }
    }
}

impl AmbientSettings {
    /// Clamp every field into its valid range.
    pub fn sanitized(self) -> Self {
        Self {
            brightness: self.brightness.clamp(0.0, 1.0),
            saturation: self.saturation.max(0.0),
            warmth: self.warmth.clamp(0.0, WARMTH_MAX),
            zones: self.zones.clamp(1, MAX_ZONES),
            fps: self.fps.clamp(MIN_FPS, MAX_FPS),
        }
    }
}

/// A raw captured frame: a flat pixel buffer plus how to read it. `row_pitch` is
/// the byte stride per row (duplication pads it), and `bgra` selects channel
/// order (duplication is BGRA, xcap RGBA).
pub struct Frame<'a> {
    pub data: &'a [u8],
    pub width: usize,
    pub height: usize,
    pub row_pitch: usize,
    pub bgra: bool,
}

/// Representative per-zone colors in a single strided pass over a raw pixel
/// buffer (BGRA from duplication, RGBA from xcap), bucketing each sampled pixel
/// into a zone by its x coordinate.
///
/// Within a zone a flat mean of a mostly white/grey region collapses to a
/// washed-out pastel, so each pixel is weighted by its saturation (squared):
/// grey UI chrome barely counts while genuinely colorful content drives the hue.
/// A plain mean is kept as a fallback for (near-)greyscale zones so we still emit
/// a sane neutral instead of dividing by ~zero. The result is the *raw* scene
/// color; the saturation boost and warmth are applied per-frame downstream (see
/// `finalize_color`).
pub fn zone_colors(frame: &Frame<'_>, zones: usize) -> Vec<Color> {
    let Frame {
        data,
        width,
        height,
        row_pitch,
        bgra,
    } = *frame;
    let zones = zones.clamp(1, MAX_ZONES);
    if width == 0 || height == 0 {
        return vec![(0, 0, 0); zones];
    }
    let total = width * height;

    // Saturation-weighted accumulators plus a plain-mean fallback, per zone.
    let mut wr = vec![0f64; zones];
    let mut wg = vec![0f64; zones];
    let mut wb = vec![0f64; zones];
    let mut wsum = vec![0f64; zones];
    let mut mr = vec![0f64; zones];
    let mut mg = vec![0f64; zones];
    let mut mb = vec![0f64; zones];
    let mut mn = vec![0f64; zones];

    // Aim for ~2k samples per zone regardless of resolution.
    let stride = (total / (2048 * zones)).max(1);
    let mut idx = 0;
    while idx < total {
        let x = idx % width;
        let y = idx / width;
        let z = (x * zones / width).min(zones - 1);
        // Honor the row pitch (duplication's staging rows are padded) and the
        // channel order (duplication hands back BGRA; xcap RGBA).
        let base = y * row_pitch + x * 4;
        let (r, g, b) = if bgra {
            (
                data[base + 2] as f64,
                data[base + 1] as f64,
                data[base] as f64,
            )
        } else {
            (
                data[base] as f64,
                data[base + 1] as f64,
                data[base + 2] as f64,
            )
        };

        let max = r.max(g).max(b);
        let min = r.min(g).min(b);
        let sat = if max > 0.0 { (max - min) / max } else { 0.0 };
        // sat^2 so a few vivid regions win decisively over a large field of
        // faintly-tinted whites.
        let weight = sat * sat;
        wr[z] += r * weight;
        wg[z] += g * weight;
        wb[z] += b * weight;
        wsum[z] += weight;

        mr[z] += r;
        mg[z] += g;
        mb[z] += b;
        mn[z] += 1.0;
        idx += stride;
    }

    (0..zones)
        .map(|z| {
            let (r, g, b) = if wsum[z] > 1e-3 {
                (wr[z] / wsum[z], wg[z] / wsum[z], wb[z] / wsum[z])
            } else if mn[z] > 0.0 {
                (mr[z] / mn[z], mg[z] / mn[z], mb[z] / mn[z])
            } else {
                (0.0, 0.0, 0.0)
            };
            // Raw scene color only. Saturation, warmth, and the black floor are
            // applied per-frame downstream (see `finalize_color`) so moving those
            // sliders retunes a static screen live instead of waiting for the
            // next captured frame.
            (r.round() as u8, g.round() as u8, b.round() as u8)
        })
        .collect()
}

/// White-balance correction for the strip's over-bright green/blue dies. Each
/// channel is attenuated by a bilinear blend of the *other* channels present
/// (see the calibration constants), so lone primaries stay vivid while mixes are
/// neutralized. `warmth` scales the correction: 0 passes color through raw, 1.0
/// applies the measured calibration, up to [`WARMTH_MAX`] overcorrects.
fn apply_warmth((r, g, b): Color, warmth: f64) -> Color {
    let w = warmth.clamp(0.0, WARMTH_MAX);
    // White balance is a property of hue, not brightness: a grey is just a dim
    // white and must get the same correction, or its suppressed green leaves
    // red+blue reading purple. Normalize by the max channel so the removal
    // depends on the color's chromaticity; the calibrated corners (max = 255)
    // are unchanged.
    let max = r.max(g).max(b) as f64;
    if max <= 0.0 {
        return (r, g, b);
    }
    let rn = r as f64 / max;
    let gn = g as f64 / max;
    let bn = b as f64 / max;
    // Fraction of each die to remove at full strength: green from the red/blue
    // beside it, blue from the red/green beside it. Red is never touched.
    let green_remove =
        GREEN_REMOVE_FROM_RED * rn + GREEN_REMOVE_FROM_BLUE * bn - GREEN_REMOVE_CROSS * rn * bn;
    let blue_remove =
        BLUE_REMOVE_FROM_RED * rn + BLUE_REMOVE_FROM_GREEN * gn - BLUE_REMOVE_CROSS * rn * gn;
    let scale =
        |c: u8, remove: f64| (c as f64 * (1.0 - w * remove)).clamp(0.0, 255.0).round() as u8;
    (r, scale(g, green_remove), scale(b, blue_remove))
}

/// Luma-preserving saturation boost: push each channel away from the color's
/// luminance by `factor`, punching up the hue without changing how bright the
/// strip reads (the brightness slider owns overall level).
fn boost_saturation(r: f64, g: f64, b: f64, factor: f64) -> Color {
    let luma = 0.299 * r + 0.587 * g + 0.114 * b;
    let push = |c: f64| (luma + (c - luma) * factor).clamp(0.0, 255.0).round() as u8;
    (push(r), push(g), push(b))
}

/// Turn a raw (smoothed) scene color into the value sent to the strip: black
/// floor, then saturation boost, then warmth. Run every frame on the current
/// settings — not baked into the captured color — so the saturation/warmth
/// sliders retune even a static screen live.
fn finalize_color(r: f64, g: f64, b: f64, saturation: f64, warmth: f64) -> Color {
    // A near-black zone carries no real color: don't let faint blue noise the
    // saturation weighting latched onto (then the boost amplifies) light the
    // strip on a black screen. Emit off.
    if r.max(g).max(b) < BLACK_FLOOR {
        return (0, 0, 0);
    }
    apply_warmth(boost_saturation(r, g, b, saturation), warmth)
}

/// Smoothing time constant, in seconds. The blend of a frame follows from this and
/// the real time since the last one, so the *feel* of the color chase stays the
/// same at any frame rate: fps only controls how fine the steps are.
const SMOOTHING_TAU: f64 = 0.1;

/// Turns the colors of the screen into what the strip has to be sent. It chases the
/// screen smoothly, and skips what the strip already shows: a screen that stands
/// still would otherwise cause a flood of identical packets.
#[derive(Default)]
pub struct Painter {
    /// The last colors of the screen.
    target: Vec<Color>,
    /// On their way to the target.
    smooth: Vec<(f64, f64, f64)>,
    sent_brightness: Option<f64>,
    sent_colors: Vec<Color>,
}

/// Only what is new.
#[derive(Debug, Default, PartialEq)]
pub struct Change {
    pub brightness: Option<f64>,
    pub colors: Option<Vec<Color>>,
}

impl Painter {
    /// `seen` is `None` when the screen did not change.
    pub fn next(
        &mut self,
        seen: Option<Vec<Color>>,
        elapsed: Duration,
        settings: &AmbientSettings,
    ) -> Change {
        if let Some(seen) = seen {
            self.target = seen;
        }

        if self.target.is_empty() {
            return Change::default();
        }

        self.chase(elapsed);

        let colors: Vec<Color> = self
            .smooth
            .iter()
            .map(|&(r, g, b)| finalize_color(r, g, b, settings.saturation, settings.warmth))
            .collect();

        let is_same = |sent: f64| (sent - settings.brightness).abs() <= 1e-3;

        let change = Change {
            brightness: (!self.sent_brightness.is_some_and(is_same)).then_some(settings.brightness),
            colors: (colors != self.sent_colors).then(|| colors.clone()),
        };

        if change.brightness.is_some() {
            self.sent_brightness = change.brightness;
        }

        self.sent_colors = colors;
        change
    }

    fn chase(&mut self, elapsed: Duration) {
        let target = self
            .target
            .iter()
            .map(|&(r, g, b)| (f64::from(r), f64::from(g), f64::from(b)));

        // The first frame, or another number of zones.
        if self.smooth.len() != self.target.len() {
            self.smooth = target.collect();
            return;
        }

        let blend = 1.0 - (-elapsed.as_secs_f64() / SMOOTHING_TAU).exp();

        for (smooth, (r, g, b)) in self.smooth.iter_mut().zip(target) {
            smooth.0 += (r - smooth.0) * blend;
            smooth.1 += (g - smooth.1) * blend;
            smooth.2 += (b - smooth.2) * blend;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RED: [u8; 4] = [255, 0, 0, 255];
    const BLUE: [u8; 4] = [0, 0, 255, 255];
    const WHITE: [u8; 4] = [255, 255, 255, 255];

    /// The zone colors of a frame made of `rows`, each padded with 4 bytes.
    fn zones_of(rows: &[&[[u8; 4]]], zones: usize, bgra: bool) -> Vec<Color> {
        let width = rows[0].len();
        let mut data = Vec::new();

        for row in rows {
            data.extend(row.iter().flatten());
            data.extend([99; 4]);
        }

        let frame = Frame {
            data: &data,
            width,
            height: rows.len(),
            row_pitch: (width + 1) * 4,
            bgra,
        };

        zone_colors(&frame, zones)
    }

    #[test]
    fn each_zone_takes_the_color_of_its_part_of_the_screen() {
        let row: &[_] = &[RED, RED, BLUE, BLUE];

        assert_eq!(zones_of(&[row, row], 2, false), [(255, 0, 0), (0, 0, 255)]);
        assert_eq!(zones_of(&[row, row], 2, true), [(0, 0, 255), (255, 0, 0)]);
    }

    #[test]
    fn vivid_pixels_win_over_white_ones() {
        assert_eq!(
            zones_of(&[&[WHITE, WHITE, WHITE, RED]], 1, false),
            [(255, 0, 0)]
        );
        assert_eq!(zones_of(&[&[WHITE, WHITE]], 1, false), [(255, 255, 255)]);
    }

    #[test]
    fn the_zone_count_stays_in_range() {
        assert_eq!(zones_of(&[&[RED]], 0, false).len(), 1);
        assert_eq!(zones_of(&[&[RED]], 99, false).len(), MAX_ZONES);
    }

    /// The targets listed above the constants. White comes out at 171, not 172.
    #[test]
    fn warmth_matches_the_calibration() {
        let calibrated = [
            ((255, 255, 255), (255, 171, 89)),
            ((255, 255, 0), (255, 82, 0)),
            ((0, 255, 255), (0, 163, 140)),
            ((255, 0, 255), (255, 0, 140)),
            ((255, 0, 0), (255, 0, 0)),
            ((0, 255, 0), (0, 255, 0)),
            ((0, 0, 255), (0, 0, 255)),
        ];

        for (screen, strip) in calibrated {
            assert_eq!(apply_warmth(screen, 1.0), strip, "{screen:?}");
            assert_eq!(apply_warmth(screen, 0.0), screen);
        }
    }

    #[test]
    fn nearly_black_is_off() {
        assert_eq!(finalize_color(0.0, 0.0, 15.0, 1.5, 1.0), (0, 0, 0));
        assert_eq!(finalize_color(0.0, 0.0, 16.0, 1.0, 1.0), (0, 0, 16));
    }

    #[test]
    fn settings_fill_in_missing_fields_and_stay_in_range() {
        let saved: AmbientSettings = serde_json::from_str(r#"{"brightness":3,"fps":500}"#).unwrap();

        let expected = AmbientSettings {
            brightness: 1.0,
            fps: MAX_FPS,
            ..AmbientSettings::default()
        };

        assert_eq!(saved.sanitized(), expected);
    }

    const FRAME: Duration = Duration::from_millis(33);

    #[test]
    fn a_still_screen_is_sent_once() {
        let settings = AmbientSettings::default();
        let mut painter = Painter::default();
        assert_eq!(painter.next(None, FRAME, &settings), Change::default());

        let first = painter.next(Some(vec![(255, 0, 0)]), FRAME, &settings);
        assert_eq!(first.brightness, Some(settings.brightness));
        assert_eq!(first.colors, Some(vec![(255, 0, 0)]));
        assert_eq!(painter.next(None, FRAME, &settings), Change::default());

        // A slider still changes a screen that stands still.
        let dimmed = AmbientSettings {
            brightness: 0.1,
            ..settings
        };
        assert_eq!(
            painter.next(None, FRAME, &dimmed),
            Change {
                brightness: Some(0.1),
                colors: None
            }
        );
    }

    #[test]
    fn colors_chase_the_screen_at_the_same_speed_at_any_frame_rate() {
        let settings = AmbientSettings::default();

        let red_after = |frames: u32| {
            let mut painter = Painter::default();
            painter.next(Some(vec![(0, 0, 0)]), FRAME, &settings);
            painter.target = vec![(200, 0, 0)];

            for _ in 0..frames {
                painter.next(None, Duration::from_millis(100) / frames, &settings);
            }

            painter.smooth[0].0.round()
        };

        // 1 - 1/e of the way after 0.1 s.
        assert_eq!((red_after(1), red_after(6)), (126.0, 126.0));
    }

    #[test]
    fn another_number_of_zones_starts_anew() {
        let settings = AmbientSettings::default();
        let mut painter = Painter::default();
        painter.next(Some(vec![(255, 0, 0)]), FRAME, &settings);

        let change = painter.next(Some(vec![(0, 255, 0), (0, 0, 255)]), FRAME, &settings);
        assert_eq!(change.colors, Some(vec![(0, 255, 0), (0, 0, 255)]));
    }
}
