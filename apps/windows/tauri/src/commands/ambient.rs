//! Ambient screen sync — drive the DX Light bias strip from the on-screen color
//! of the primary monitor (an Ambilight effect).
//!
//! The strip is split into N horizontal zones (left → right), each driven by the
//! representative color of the matching vertical slice of the screen, in a
//! single multi-segment packet per frame. The strip is opened once and the HID
//! handle reused for the life of the loop (re-enumerating HID every frame is far
//! too heavy). Frames come from a persistent DXGI Desktop Duplication session
//! (see [`desktop_duplication`](crate::commands::desktop_duplication)) — opened
//! once, then `AcquireNextFrame` each loop — which is ~30× faster than xcap's
//! per-call capture; xcap remains a fallback. Per-zone colors are exponentially
//! smoothed (frame-rate-independent) so transitions feel fluid, not strobing.
//!
//! Brightness, saturation, zone count, and frame rate are all live-tunable from
//! the UI without tearing the loop down. The MSI / Dynamic Lighting targets
//! remain out of scope here — see the follow-up plan.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use once_cell::sync::{Lazy, OnceCell};
use pane_core::screen_sync::{finalize_color, zone_colors, Frame, Settings};
use pane_core::store;
use tauri::{AppHandle, Manager};

use crate::commands::desktop_duplication::DesktopDuplicator;
use crate::commands::{capture, dx_light, light_state};
use crate::hardware::LIGHTS;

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

// ── Persisted settings ─────────────────────────────────────────────────────────

/// In-memory copy of the persisted settings, seeded from disk on first access.
static SETTINGS: Lazy<Mutex<Settings>> =
    Lazy::new(|| Mutex::new(load_settings().unwrap_or_default()));

/// Identifier-scoped storage dir, bound once at startup (mirrors `light_state`).
static SETTINGS_DIR: OnceCell<PathBuf> = OnceCell::new();

/// Bind settings storage to the identifier-scoped local data dir. Called once
/// from Tauri `setup` before any ambient command can run.
pub fn init_storage(app: &AppHandle) {
    match app.path().app_local_data_dir() {
        Ok(dir) => {
            let _ = SETTINGS_DIR.set(dir);
        }
        Err(e) => eprintln!("[ambient] could not resolve local data dir: {e}"),
    }
}

fn settings_path() -> Option<PathBuf> {
    if let Some(dir) = SETTINGS_DIR.get() {
        return Some(dir.join("ambient-sync.json"));
    }
    let local = std::env::var_os("LOCALAPPDATA")?;
    Some(PathBuf::from(local).join("Pane").join("ambient-sync.json"))
}

fn load_settings() -> Option<Settings> {
    store::load(&settings_path()?).map(Settings::sanitized)
}

fn persist_settings(settings: &Settings) {
    let Some(path) = settings_path() else {
        return;
    };
    if let Err(e) = store::save(&path, settings) {
        eprintln!("[ambient] {e}");
    }
}

fn current_settings() -> Settings {
    *SETTINGS.lock().unwrap()
}

/// Managed Tauri state: the currently running sync loop, if any.
#[derive(Default)]
pub struct AmbientSync(Mutex<Option<Worker>>);

struct Worker {
    running: Arc<AtomicBool>,
    /// Shared so the sliders can retune a live loop without the cost of tearing
    /// the worker down and re-opening the strip.
    settings: Arc<Mutex<Settings>>,
    join: Option<JoinHandle<()>>,
}

impl AmbientSync {
    pub(crate) fn is_running(&self) -> bool {
        self.0
            .lock()
            .unwrap()
            .as_ref()
            .map(|w| w.running.load(Ordering::Relaxed))
            .unwrap_or(false)
    }
}

fn run_loop(running: Arc<AtomicBool>, settings: Arc<Mutex<Settings>>) {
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
            match capture::primary_monitor() {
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
        let mut lost: Option<String> = None;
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
                Err(e) => lost = Some(e.to_string()),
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
                CaptureSource::Xcap(_) => capture::primary_monitor().map(CaptureSource::Xcap),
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
    restore_dxlight();
}

/// On stop, return the strip to the user's last persisted manual color (or off)
/// so it doesn't freeze on whatever frame happened to be on screen.
fn restore_dxlight() {
    let states = light_state::snapshot();
    let Some(state) = states.get("dxlight") else {
        return;
    };
    let result = if state.on {
        dx_light::apply_dx_light_inner(state.r, state.g, state.b, state.brightness)
    } else {
        dx_light::dx_light_off_inner()
    };
    if let Err(e) = result {
        eprintln!("[ambient] failed to restore DX Light after sync: {e}");
    }
}

// ── Tauri commands ────────────────────────────────────────────────────────────
//
// The live `set_ambient_*` setters only store a value for the loop to read, so
// they stay synchronous: that keeps a fast slider drag in order.

#[tauri::command]
pub async fn start_ambient_sync(
    app: AppHandle,
    brightness: f64,
    saturation: Option<f64>,
    warmth: Option<f64>,
    zones: Option<usize>,
    fps: Option<u32>,
) -> Result<(), String> {
    let default = Settings::default();

    let settings = Settings {
        brightness,
        saturation: saturation.unwrap_or(default.saturation),
        warmth: warmth.unwrap_or(default.warmth),
        zones: zones.unwrap_or(default.zones),
        fps: fps.unwrap_or(default.fps),
    };

    LIGHTS
        .run(move || start_with(&app.state::<AmbientSync>(), settings))
        .await
}

/// Start the loop. Does nothing if one is already live.
fn start_with(state: &AmbientSync, settings: Settings) -> Result<(), String> {
    let mut guard = state.0.lock().unwrap();
    // Reap a previous loop that exited on its own (device unplugged, capture
    // error) before deciding whether one is already live.
    if let Some(worker) = guard.as_ref() {
        if !worker.running.load(Ordering::Relaxed) {
            if let Some(mut worker) = guard.take() {
                if let Some(join) = worker.join.take() {
                    let _ = join.join();
                }
            }
        }
    }
    if guard.is_some() {
        // Already running — let the caller stop/start to change settings.
        return Ok(());
    }

    let running = Arc::new(AtomicBool::new(true));
    let thread_running = running.clone();
    let settings = Arc::new(Mutex::new(settings));
    let thread_settings = settings.clone();
    let join = std::thread::Builder::new()
        .name("ambient-sync".into())
        .spawn(move || run_loop(thread_running, thread_settings))
        .map_err(|e| format!("Failed to start ambient sync thread: {e}"))?;

    *guard = Some(Worker {
        running,
        settings,
        join: Some(join),
    });
    Ok(())
}

/// Restart the loop from the persisted settings. Used by the wake handler to
/// bring screen-sync back after it was stopped for sleep. No-op if a loop is
/// somehow already live.
pub(crate) fn restart_from_persisted(state: &AmbientSync) -> Result<(), String> {
    start_with(state, current_settings())
}

/// Retune a live loop without restarting it. Does nothing when none is running.
fn retune(state: &AmbientSync, change: impl FnOnce(&mut Settings)) {
    if let Some(worker) = state.0.lock().unwrap().as_ref() {
        change(&mut worker.settings.lock().unwrap());
    }
}

#[tauri::command]
pub fn set_ambient_brightness(
    state: tauri::State<'_, AmbientSync>,
    brightness: f64,
) -> Result<(), String> {
    retune(&state, |settings| settings.brightness = brightness);
    Ok(())
}

#[tauri::command]
pub fn set_ambient_saturation(
    state: tauri::State<'_, AmbientSync>,
    saturation: f64,
) -> Result<(), String> {
    retune(&state, |settings| settings.saturation = saturation);
    Ok(())
}

#[tauri::command]
pub fn set_ambient_warmth(state: tauri::State<'_, AmbientSync>, warmth: f64) -> Result<(), String> {
    retune(&state, |settings| settings.warmth = warmth);
    Ok(())
}

#[tauri::command]
pub fn set_ambient_zones(state: tauri::State<'_, AmbientSync>, zones: usize) -> Result<(), String> {
    retune(&state, |settings| settings.zones = zones);
    Ok(())
}

#[tauri::command]
pub fn set_ambient_fps(state: tauri::State<'_, AmbientSync>, fps: u32) -> Result<(), String> {
    retune(&state, |settings| settings.fps = fps);
    Ok(())
}

#[tauri::command]
pub async fn stop_ambient_sync(app: AppHandle) -> Result<(), String> {
    LIGHTS
        .run(move || {
            stop(&app.state::<AmbientSync>());
            Ok(())
        })
        .await
}

/// Stop the loop and block until the worker thread has finished restoring the
/// strip. Safe to call when nothing is running.
pub(crate) fn stop(state: &AmbientSync) {
    let worker = state.0.lock().unwrap().take();
    if let Some(mut worker) = worker {
        worker.running.store(false, Ordering::Relaxed);
        if let Some(join) = worker.join.take() {
            let _ = join.join();
        }
    }
}

#[tauri::command]
pub fn ambient_sync_status(state: tauri::State<'_, AmbientSync>) -> bool {
    state.is_running()
}

/// The persisted screen-sync settings, used to seed the UI sliders on load.
#[tauri::command]
pub fn get_ambient_settings() -> Settings {
    current_settings()
}

/// Persist screen-sync settings. The UI calls this (debounced) as the sliders
/// move, so the tuning survives restarts. Independent of whether a loop is
/// running — the live `set_ambient_*` commands handle retuning an active loop.
#[tauri::command]
pub async fn save_ambient_settings(settings: Settings) -> Result<(), String> {
    let settings = settings.sanitized();

    LIGHTS
        .run(move || {
            *SETTINGS.lock().unwrap() = settings;
            persist_settings(&settings);
            Ok(())
        })
        .await
}
