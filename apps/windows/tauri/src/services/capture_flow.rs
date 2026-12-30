//! From the moment a capture is asked for until its windows close again. Commands and
//! shortcuts both start here.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use pane_core::capture::Capture;
use pane_core::hotkeys::CaptureAction;
use pane_core::{Error, ErrorCode, Result};
use tauri::{AppHandle, Emitter, Manager};

use crate::hardware::CAPTURE;
use crate::platform::capture_sound;
use crate::popups::{self, Popup};
use crate::services::captures::{self, captures};

/// How long Windows takes to fade a window or a menu out.
pub const FADE_OUT: Duration = Duration::from_millis(250);

/// Why the last capture failed. The preview shows this until it is closed, because
/// no other window may be open to tell the user.
fn failure() -> MutexGuard<'static, Option<Error>> {
    static FAILURE: Mutex<Option<Error>> = Mutex::new(None);

    FAILURE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Loads the windows in the background, so that the first use of each is fast.
pub fn prepare(app: &AppHandle) -> Result<()> {
    for popup in [
        Popup::AreaSelector,
        Popup::CapturePreview,
        Popup::CaptureZoom,
    ] {
        popups::open(app, popup)?;
    }

    Ok(())
}

/// For a shortcut, which works while the main window is hidden.
pub async fn run_shortcut(app: &AppHandle, action: CaptureAction) {
    let done = match action {
        CaptureAction::Fullscreen => take_screen(app).await,
        CaptureAction::Area => select_area(app),
    };

    if let Err(e) = done {
        show_failure(app, e);
    }
}

pub async fn take_screen(app: &AppHandle) -> Result<()> {
    CAPTURE.run(captures::take_screen).await?;
    show_new_capture(app)
}

/// For the button in the main window, which would otherwise be in the picture.
pub async fn take_screen_behind_pane(app: &AppHandle) -> Result<()> {
    let main = app
        .get_webview_window("main")
        .ok_or("The main window is missing.")?;

    main.hide().map_err(Error::failed)?;
    tokio::time::sleep(FADE_OUT).await;
    let taken = CAPTURE.run(captures::take_screen).await;
    let shown = main.show().map_err(Error::failed);

    taken?;
    shown?;
    show_new_capture(app)
}

/// Lets the user draw the area to capture.
pub fn select_area(app: &AppHandle) -> Result<()> {
    let window = popups::open(app, Popup::AreaSelector)?;

    app.emit_to(window.label(), "reset-area-selector", ())
        .map_err(Error::failed)?;
    popups::show(&window)
}

/// The area is in physical pixels of the main screen. The selector is hidden by
/// then, so the preview shows what went wrong.
pub async fn take_area(app: &AppHandle, area: (i32, i32, u32, u32)) -> Result<()> {
    popups::hide(app, Popup::AreaSelector)?;

    // Windows still draws the selection for a few frames.
    tokio::time::sleep(Duration::from_millis(120)).await;

    let (x, y, width, height) = area;

    let taken = CAPTURE
        .run(move || captures::take_area(x, y, width, height))
        .await
        .and_then(|()| show_new_capture(app));

    if let Err(e) = taken {
        show_failure(app, e);
    }

    Ok(())
}

fn show_new_capture(app: &AppHandle) -> Result<()> {
    *failure() = None;
    capture_sound::play_capture_sound(app);
    show_preview(app)
}

fn show_failure(app: &AppHandle, error: Error) {
    eprintln!("[capture] failed: {error}");
    *failure() = Some(error);

    if let Err(e) = show_preview(app) {
        eprintln!("[capture] could not show why: {e}");
    }
}

/// What the preview has to show. `None` before the first capture.
pub fn shown_in_preview() -> Result<Option<Arc<Capture>>> {
    match failure().clone() {
        Some(error) => Err(error),
        None => Ok(captures().latest().ok()),
    }
}

fn show_preview(app: &AppHandle) -> Result<()> {
    // It would still show the capture before this one.
    let _ = popups::hide(app, Popup::CaptureZoom);

    show_card(app)?;
    popups::refresh(app, Popup::CapturePreview)
}

pub fn show_card(app: &AppHandle) -> Result<()> {
    popups::show(&popups::open(app, Popup::CapturePreview)?)
}

pub fn hide_preview(app: &AppHandle) -> Result<()> {
    *failure() = None;
    popups::hide(app, Popup::CapturePreview)
}

/// Whether the preview is visible now. Fails when there is nothing to show yet.
pub fn toggle_preview(app: &AppHandle) -> Result<bool> {
    if popups::is_visible(app, Popup::CapturePreview) {
        hide_preview(app)?;
        return Ok(false);
    }

    if captures().latest().is_err() {
        return Err(Error::new(ErrorCode::NotFound, "Take a capture first."));
    }

    show_preview(app)?;
    Ok(true)
}

/// Whether the enlarged capture is visible now.
pub fn toggle_zoom(app: &AppHandle) -> Result<bool> {
    if popups::is_visible(app, Popup::CaptureZoom) {
        hide_zoom(app)?;
        return Ok(false);
    }

    let window = popups::open_zoom(app, captures().latest()?.size())?;
    popups::refresh(app, Popup::CaptureZoom)?;
    popups::show(&window)?;
    Ok(true)
}

pub fn hide_zoom(app: &AppHandle) -> Result<()> {
    popups::hide(app, Popup::CaptureZoom)?;

    // The next press of the space bar has to reach the card.
    if let Some(card) = popups::find(app, Popup::CapturePreview) {
        let _ = card.set_focus();
    }

    Ok(())
}

pub fn open_editor(app: &AppHandle) -> Result<()> {
    let window = popups::open(app, Popup::ImageEditor)?;
    popups::refresh(app, Popup::ImageEditor)?;
    popups::show(&window)
}

/// The editor saves first: closing it any sooner would lose the edit.
pub async fn finish_edit(app: &AppHandle, copy: Option<u64>) -> Result<()> {
    if let Some(id) = copy {
        CAPTURE.run(move || captures::copy(id)).await?;
    }

    popups::hide(app, Popup::ImageEditor)?;
    popups::refresh(app, Popup::CapturePreview)
}

/// The window does not close by itself, because the page first asks what to do with
/// unsaved changes.
pub fn ask_to_close_editor(app: &AppHandle) {
    let _ = app.emit_to(Popup::ImageEditor.label(), "close-editor", ());
}
