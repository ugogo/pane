//! Screen sync: the strip behind the main screen takes the colors of what is on it
//! (an Ambilight effect).
//!
//! A thread looks at the screen and passes its colors to the [`strip`], which
//! decides whether they show. While the PC sleeps they do not, but the thread goes
//! on. It ends when the strip no longer syncs, for example once it is unplugged.
//!
//! Frames come from a persistent DXGI Desktop Duplication session, about 30 times
//! faster than a capture with xcap, which remains as a fallback.

use pane_core::problem;
use std::sync::{mpsc, Arc, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use pane_core::screen_sync::{zone_colors, AmbientSettings, Color, Frame};
use pane_core::{Error, Result};
use tauri::{AppHandle, Emitter};

use crate::platform::desktop_duplication::DesktopDuplicator;
use crate::platform::screen;
use crate::services::strip::strip;
use crate::settings::settings;
use crate::tray;

struct Worker {
    /// Shared, so that the sliders change a running loop.
    settings: Arc<Mutex<AmbientSettings>>,
    thread: JoinHandle<()>,
}

fn worker() -> MutexGuard<'static, Option<Worker>> {
    static WORKER: Mutex<Option<Worker>> = Mutex::new(None);

    WORKER.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn is_running() -> bool {
    strip().is_syncing()
}

/// The user turned it on: it comes back after a restart. Blocks, as [`start`] does.
pub fn turn_on(app: &AppHandle, settings: AmbientSettings) -> Result<()> {
    start(app, settings)?;
    remember(true);
    Ok(())
}

/// The user turned it off, for good. Blocks: run it on the `LIGHTS` queue.
pub fn turn_off() -> Result<()> {
    remember(false);
    stop()
}

/// Goes on if the user had it on. Returns whether it started now. Blocks, as
/// [`start`] does.
pub fn resume(app: &AppHandle) -> Result<bool> {
    if is_running() || !settings().screen_sync_switch.get().on {
        return Ok(false);
    }

    start(app, saved_settings()).map(|()| true)
}

fn remember(on: bool) {
    settings()
        .screen_sync_switch
        .update_even_if_unsaved(|switch| switch.on = on);
}

/// Returns once the strip and the screen both work. Does nothing when it already
/// runs. Blocks: run it on the `LIGHTS` queue.
fn start(app: &AppHandle, settings: AmbientSettings) -> Result<()> {
    if is_running() {
        return Ok(());
    }

    let mut worker = worker();

    // One that stopped by itself. It must not see that the strip syncs again.
    if let Some(ended) = worker.take() {
        let _ = ended.thread.join();
    }

    strip().start_sync()?;

    match start_worker(app.clone(), settings) {
        Ok(started) => {
            *worker = Some(started);
            Ok(())
        }
        Err(e) => {
            let _ = strip().stop_sync();
            Err(e)
        }
    }
}

fn start_worker(app: AppHandle, settings: AmbientSettings) -> Result<Worker> {
    let settings = Arc::new(Mutex::new(settings));
    let (ready, is_ready) = mpsc::channel();

    let thread = thread::Builder::new()
        .name("ambient-sync".into())
        .spawn({
            let settings = settings.clone();

            // The capture belongs to the thread that opened it.
            move || match Source::open() {
                Ok(source) => {
                    let _ = ready.send(Ok(()));
                    run(&app, source, &settings);
                }
                Err(e) => {
                    let _ = ready.send(Err(e));
                }
            }
        })
        .map_err(Error::failed)?;

    is_ready.recv().map_err(Error::failed)??;

    Ok(Worker { settings, thread })
}

/// Tells the tray menu and the Lights page whether it runs.
pub fn show_state(app: &AppHandle) {
    tray::refresh(app);
    let _ = app.emit_to("main", "lights-changed", ());
}

/// Pane closes: the strip gets its own color back, and sync comes back with Pane.
pub fn close() {
    if !is_running() {
        return;
    }

    if let Err(e) = stop() {
        problem!("[ambient] could not give the strip its color back: {e}");
    }
}

/// Gives the strip its own color back.
fn stop() -> Result<()> {
    let stopped = strip().stop_sync();
    let worker = worker().take();

    if let Some(worker) = worker {
        let _ = worker.thread.join();
    }

    stopped
}

/// Changes a running loop without a restart. Does nothing when none runs.
pub fn retune(settings: AmbientSettings) {
    if let Some(worker) = worker().as_ref() {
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

fn run(app: &AppHandle, mut source: Source, settings: &Mutex<AmbientSettings>) {
    let mut last_frame = Instant::now();

    while strip().is_syncing() {
        let started = Instant::now();
        let settings = settings.lock().unwrap().sanitized();
        let frame = Duration::from_secs_f64(1.0 / f64::from(settings.fps));

        match source.next(frame, settings.zones) {
            Ok(colors) => {
                let elapsed = started - last_frame;
                last_frame = started;

                if let Err(e) = strip().paint(colors, elapsed, &settings) {
                    problem!("[ambient] the strip stopped answering: {e}");
                    show_state(app);
                    return;
                }
            }
            Err(e) => {
                problem!("[ambient] capture lost: {e}");
                source.reopen();
            }
        }

        thread::sleep(frame.saturating_sub(started.elapsed()));
    }
}

enum Source {
    Duplication(DesktopDuplicator),
    /// For the few systems that refuse duplication.
    Xcap(xcap::Monitor),
}

impl Source {
    fn open() -> Result<Self> {
        DesktopDuplicator::new()
            .map(Self::Duplication)
            .or_else(|e| {
                problem!("[ambient] desktop duplication unavailable ({e}); falling back to xcap");
                screen::primary_monitor().map(Self::Xcap)
            })
    }

    /// The color of each zone, or `None` when the screen did not change. Waits up
    /// to one frame for a change, which sets the pace on a still screen.
    fn next(&mut self, frame: Duration, zones: usize) -> Result<Option<Vec<Color>>> {
        match self {
            Self::Duplication(duplication) => {
                let mut colors = None;
                let timeout = (frame.as_millis() as u32).max(1);

                duplication.next_frame(timeout, |data, width, height, row_pitch| {
                    let frame = Frame {
                        data,
                        width: width as usize,
                        height: height as usize,
                        row_pitch: row_pitch as usize,
                        bgra: true,
                    };
                    colors = Some(zone_colors(&frame, zones));
                })?;

                Ok(colors)
            }
            Self::Xcap(monitor) => {
                let image = monitor.capture_image().map_err(Error::failed)?;
                let (width, height) = (image.width() as usize, image.height() as usize);

                let frame = Frame {
                    data: image.as_raw(),
                    width,
                    height,
                    row_pitch: width * 4,
                    bgra: false,
                };

                Ok(Some(zone_colors(&frame, zones)))
            }
        }
    }

    /// After a change of resolution, a secure desktop or a reset of the GPU. Both
    /// kinds hold on to a graphics card that may be gone.
    fn reopen(&mut self) {
        let reopened = match self {
            Self::Duplication(_) => DesktopDuplicator::new().map(Self::Duplication),
            Self::Xcap(_) => screen::primary_monitor().map(Self::Xcap),
        };

        match reopened {
            Ok(source) => *self = source,
            Err(e) => {
                // A reset takes a second or two. The next frame fails and tries again.
                problem!("[ambient] could not reopen the capture: {e}");
                thread::sleep(Duration::from_millis(500));
            }
        }
    }
}
