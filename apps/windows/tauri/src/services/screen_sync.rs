//! Ambient screen sync — drive the DX Light bias strip from the on-screen color
//! of the primary monitor (an Ambilight effect).
//!
//! The strip is split into N horizontal zones (left → right), each driven by the
//! representative color of the matching vertical slice of the screen, in a
//! single multi-segment packet per frame. The strip is opened once and the HID
//! handle reused for the life of the loop (re-enumerating HID every frame is far
//! too heavy). Frames come from a persistent DXGI Desktop Duplication session
//! (see [`desktop_duplication`](crate::platform::desktop_duplication)) — opened
//! once, then `AcquireNextFrame` each loop — which is ~30× faster than xcap's
//! per-call capture; xcap remains a fallback. Per-zone colors are exponentially
//! smoothed (frame-rate-independent) so transitions feel fluid, not strobing.
//!
//! Brightness, saturation, zone count, and frame rate are all live-tunable from
//! the UI without tearing the loop down. The MSI / Dynamic Lighting targets
//! remain out of scope here — see the follow-up plan.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use pane_core::screen_sync::{finalize_color, zone_colors, AmbientSettings, Frame};
use pane_core::{Error, Result};

use crate::platform::desktop_duplication::DesktopDuplicator;
use crate::platform::dx_light::{self, DxLight};
use crate::platform::screen;
use crate::services::lights::lights;
use crate::settings::settings;

/// Where ambient frames come from. Desktop Duplication is the fast persistent
/// path; xcap is the fallback if duplication can't initialize (unusual GPU
/// setups, HDR formats we don't decode).
enum CaptureSource {
    Dupl(DesktopDuplicator),
    Xcap(xcap::Monitor),
}

/// Smoothing time constant, in seconds. The per-frame blend factor is derived
/// from this and the real time since the last frame, so the *feel* of the color
/// chase stays constant regardless of frame rate — fps then only controls update
/// granularity, not how fast colors settle. ~0.1s matches the old fixed 0.35/frame
/// blend at the default 24 fps.
const SMOOTHING_TAU: f64 = 0.1;

static WORKER: Mutex<Option<Worker>> = Mutex::new(None);

struct Worker {
    running: Arc<AtomicBool>,
    /// Shared so the sliders can retune a live loop without the cost of tearing
    /// the worker down and re-opening the strip.
    settings: Arc<Mutex<AmbientSettings>>,
    join: JoinHandle<()>,
}

impl Worker {
    fn is_running(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    /// Waits until the strip has its own color back.
    fn stop(self) {
        self.running.store(false, Ordering::Relaxed);
        let _ = self.join.join();
    }
}

pub fn is_running() -> bool {
    WORKER
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(Worker::is_running)
}

/// Does nothing when it already runs. Blocks: run it on the `LIGHTS` queue.
pub fn start(settings: AmbientSettings) -> Result<()> {
    let mut current = WORKER.lock().unwrap();

    if current.as_ref().is_some_and(Worker::is_running) {
        return Ok(());
    }

    // One that stopped by itself, because the strip was unplugged for example.
    if let Some(ended) = current.take() {
        ended.stop();
    }

    let running = Arc::new(AtomicBool::new(true));
    let settings = Arc::new(Mutex::new(settings));

    let join = std::thread::Builder::new()
        .name("ambient-sync".into())
        .spawn({
            let (running, settings) = (running.clone(), settings.clone());
            move || run_loop(running, settings)
        })
        .map_err(Error::failed)?;

    *current = Some(Worker {
        running,
        settings,
        join,
    });
    Ok(())
}

/// Blocks until the strip has its own color back: run it on the `LIGHTS` queue.
pub fn stop() {
    let worker = WORKER.lock().unwrap().take();

    if let Some(worker) = worker {
        worker.stop();
    }
}

/// Changes a running loop without a restart. Does nothing when none runs.
pub fn retune(settings: AmbientSettings) {
    if let Some(worker) = WORKER.lock().unwrap().as_ref() {
        *worker.settings.lock().unwrap() = settings;
    }
}

pub fn saved_settings() -> AmbientSettings {
    settings().screen_sync.get().sanitized()
}

/// For the next start: this does not change a running loop.
pub fn save_settings(new: AmbientSettings) {
    settings()
        .screen_sync
        .update_even_if_unsaved(|saved| *saved = new.sanitized());
}

fn run_loop(running: Arc<AtomicBool>, settings: Arc<Mutex<AmbientSettings>>) {
    // Open the strip once and keep `api` alive for the whole loop (the handle
    // borrows from it). Bail out — leaving `running` flipped off — if either
    // the device or the monitor can't be acquired.
    let api = match hidapi::HidApi::new() {
        Ok(api) => api,
        Err(e) => {
            eprintln!("[ambient] hidapi init failed: {e}");
            running.store(false, Ordering::Relaxed);
            return;
        }
    };
    let handle = match dx_light::open_device(&api) {
        Ok(h) => h,
        Err(e) => {
            eprintln!("[ambient] could not open DX Light: {e}");
            running.store(false, Ordering::Relaxed);
            return;
        }
    };
    // Prefer the persistent DXGI duplication path; fall back to xcap only if it
    // can't initialize, so the feature still works on setups duplication rejects.
    let mut source = match DesktopDuplicator::new() {
        Ok(d) => CaptureSource::Dupl(d),
        Err(e) => {
            eprintln!("[ambient] desktop duplication unavailable ({e}); falling back to xcap");
            match screen::primary_monitor() {
                Ok(m) => CaptureSource::Xcap(m),
                Err(e2) => {
                    eprintln!("[ambient] no monitor to sync: {e2}");
                    running.store(false, Ordering::Relaxed);
                    return;
                }
            }
        }
    };

    // Latest sampled per-zone colors; smoothing chases this. Held across frames so
    // a "no new frame" result (static screen) keeps converging toward it.
    let mut target: Vec<(u8, u8, u8)> = Vec::new();
    // Per-zone smoothed colors; reset whenever the zone count changes.
    let mut smooth: Vec<(f64, f64, f64)> = Vec::new();
    // Resend brightness/zones only when they actually change. With duplication a
    // static screen loops at full fps, so this skips a flood of identical packets
    // once colors have settled.
    let mut last_brightness: Option<f64> = None;
    let mut last_out: Option<Vec<(u8, u8, u8)>> = None;
    // Wall-clock of the previous iteration, for frame-rate-independent smoothing.
    let mut last_frame = Instant::now();

    while running.load(Ordering::Relaxed) {
        let started = Instant::now();
        // Real elapsed time since the last frame drives the blend factor, so the
        // settle time is the same whether we're running at 5 or 60 fps.
        let dt = started.duration_since(last_frame).as_secs_f64();
        last_frame = started;
        let alpha = if dt > 0.0 {
            1.0 - (-dt / SMOOTHING_TAU).exp()
        } else {
            1.0
        };
        let now = settings.lock().unwrap().sanitized();
        let frame = Duration::from_secs_f64(1.0 / now.fps as f64);

        // Block up to roughly one frame budget waiting for a new frame, so the
        // wait itself paces a static screen instead of busy-spinning.
        let timeout_ms = (frame.as_millis() as u32).max(1);
        let mut new_colors: Option<Vec<(u8, u8, u8)>> = None;
        let mut lost: Option<Error> = None;
        match &mut source {
            CaptureSource::Dupl(d) => {
                if let Err(e) = d.next_frame(timeout_ms, |data, w, h, pitch| {
                    new_colors = Some(zone_colors(
                        &Frame {
                            data,
                            width: w as usize,
                            height: h as usize,
                            row_pitch: pitch as usize,
                            bgra: true,
                        },
                        now.zones,
                    ));
                }) {
                    lost = Some(e);
                }
            }
            CaptureSource::Xcap(m) => match m.capture_image() {
                Ok(img) => {
                    new_colors = Some(zone_colors(
                        &Frame {
                            data: img.as_raw(),
                            width: img.width() as usize,
                            height: img.height() as usize,
                            row_pitch: img.width() as usize * 4,
                            bgra: false,
                        },
                        now.zones,
                    ));
                }
                Err(e) => lost = Some(Error::failed(e)),
            },
        }

        if let Some(e) = lost {
            // A lost capture session (mode change, secure desktop, resolution
            // switch, or a GPU reset / device-removed) is recoverable — rebuild
            // the source and retry next frame. Both paths cache a device/handle
            // bound to the (now dead) adapter, so a device-removed needs a fresh
            // one whether we're on duplication or the xcap fallback.
            let rebuilt = match source {
                CaptureSource::Dupl(_) => DesktopDuplicator::new().map(CaptureSource::Dupl),
                CaptureSource::Xcap(_) => screen::primary_monitor().map(CaptureSource::Xcap),
            };
            match rebuilt {
                Ok(s) => {
                    eprintln!("[ambient] capture lost ({e}); source rebuilt");
                    source = s;
                }
                Err(e2) => {
                    // The GPU is still recovering (a TDR reset can take a second
                    // or two). Don't kill the loop — back off briefly and keep
                    // retrying so sync resumes once the device is back, instead
                    // of silently dying until the user restarts.
                    eprintln!("[ambient] capture lost ({e}); rebuild failed ({e2}); retrying");
                    std::thread::sleep(Duration::from_millis(500));
                }
            }
            continue;
        }

        // A fresh frame updates the target; a "no new frame" result leaves it,
        // so smoothing keeps converging toward the last seen colors.
        if let Some(colors) = new_colors {
            target = colors;
        }

        if !target.is_empty() {
            if smooth.len() != target.len() {
                smooth = target
                    .iter()
                    .map(|&(r, g, b)| (r as f64, g as f64, b as f64))
                    .collect();
            } else {
                for (s, &(r, g, b)) in smooth.iter_mut().zip(target.iter()) {
                    s.0 += (r as f64 - s.0) * alpha;
                    s.1 += (g as f64 - s.1) * alpha;
                    s.2 += (b as f64 - s.2) * alpha;
                }
            }

            if last_brightness.is_none_or(|b| (b - now.brightness).abs() > 1e-3) {
                if let Err(e) = dx_light::write_brightness(&handle, now.brightness) {
                    eprintln!("[ambient] brightness write failed: {e}");
                    break;
                }
                last_brightness = Some(now.brightness);
            }

            let out: Vec<(u8, u8, u8)> = smooth
                .iter()
                .map(|&(r, g, b)| finalize_color(r, g, b, now.saturation, now.warmth))
                .collect();
            if last_out.as_deref() != Some(out.as_slice()) {
                if let Err(e) = dx_light::write_zones(&handle, &out) {
                    eprintln!("[ambient] strip write failed: {e}");
                    break;
                }
                last_out = Some(out);
            }
        }

        let elapsed = started.elapsed();
        if elapsed < frame {
            std::thread::sleep(frame - elapsed);
        }
    }

    running.store(false, Ordering::Relaxed);

    // Return the strip to the user's own color (or off), so that it doesn't
    // freeze on whatever was on screen.
    if let Err(e) = lights().restore(&DxLight::id()) {
        eprintln!("[ambient] failed to restore DX Light after sync: {e}");
    }
}
