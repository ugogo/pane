use std::time::Duration;

use pane_core::{Error, Result};
use tauri::{AppHandle, Emitter, Manager};

use crate::commands::capture::{self, LatestCapture};
use crate::hardware::CAPTURE;
use crate::popups::{self, Popup};
use crate::{accent_popup, commands::capture_sound};

/// Loads the popups in the background, so that the first use of each is fast.
#[tauri::command]
pub async fn prepare_popups(app: AppHandle) -> Result<()> {
    let (_, screen) = popups::main_screen(&app)?;

    popups::open(&app, Popup::AreaSelector, screen.area_selector(), &[])?;
    popups::open(&app, Popup::CapturePreview, screen.capture_preview(), &[])?;
    popups::open(&app, Popup::CaptureZoom, screen.capture_zoom(None), &[])?;

    accent_popup::prepare(&app);
    Ok(())
}

/// Takes the picture and shows it, for the button and for the shortcut.
#[tauri::command]
pub async fn capture_fullscreen(app: AppHandle) -> Result<()> {
    take_and_show(app, capture::perform_fullscreen_capture).await
}

/// Takes the picture of the selected area, in physical pixels of the main screen.
#[tauri::command]
pub async fn commit_region_capture(
    app: AppHandle,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<()> {
    popups::hide(&app, Popup::AreaSelector)?;

    // Windows still draws the selection for a few frames.
    tokio::time::sleep(Duration::from_millis(120)).await;

    take_and_show(app, move |app| {
        capture::perform_region_capture(app, x, y, width, height)
    })
    .await
}

async fn take_and_show(
    app: AppHandle,
    take: impl FnOnce(&AppHandle) -> Result<()> + Send + 'static,
) -> Result<()> {
    let capture_app = app.clone();

    CAPTURE
        .run(move || {
            take(&capture_app)?;
            capture_sound::play_capture_sound(&capture_app);
            Ok(())
        })
        .await?;

    show_preview(&app)
}

#[tauri::command]
pub async fn show_area_selector(app: AppHandle) -> Result<()> {
    let (_, screen) = popups::main_screen(&app)?;
    let window = popups::open(&app, Popup::AreaSelector, screen.area_selector(), &[])?;

    app.emit_to(window.label(), "reset-area-selector", ())
        .map_err(Error::failed)?;
    popups::show(&window)
}

#[tauri::command]
pub async fn hide_area_selector(app: AppHandle) -> Result<()> {
    popups::hide(&app, Popup::AreaSelector)
}

#[tauri::command]
pub fn area_selector_origin(app: AppHandle) -> Result<(i32, i32)> {
    let window = popups::find(&app, Popup::AreaSelector).ok_or("The area selector is not open.")?;
    let position = window.outer_position().map_err(Error::failed)?;
    Ok((position.x, position.y))
}

fn show_preview(app: &AppHandle) -> Result<()> {
    // It would still show the capture before this one.
    let _ = popups::hide(app, Popup::CaptureZoom);

    show_card(app)?;
    popups::refresh(app, Popup::CapturePreview)
}

fn show_card(app: &AppHandle) -> Result<()> {
    let (_, screen) = popups::main_screen(app)?;
    let window = popups::open(app, Popup::CapturePreview, screen.capture_preview(), &[])?;
    popups::show(&window)
}

/// The page has drawn the capture and is about to slide it in.
#[tauri::command]
pub async fn preview_ready(app: AppHandle) -> Result<()> {
    show_card(&app)
}

#[tauri::command]
pub async fn hide_capture_preview(app: AppHandle) -> Result<()> {
    popups::hide(&app, Popup::CapturePreview)
}

/// Whether the preview is visible now.
#[tauri::command]
pub async fn toggle_capture_preview(app: AppHandle) -> Result<bool> {
    if popups::is_visible(&app, Popup::CapturePreview) {
        popups::hide(&app, Popup::CapturePreview)?;
        return Ok(false);
    }

    show_preview(&app)?;
    Ok(true)
}

/// Runs on the main thread, without a detour, so that it closes at once.
#[tauri::command]
pub fn hide_capture_zoom(app: AppHandle) -> Result<()> {
    popups::hide(&app, Popup::CaptureZoom)?;

    // The next press of the space bar has to reach the card.
    if let Some(card) = popups::find(&app, Popup::CapturePreview) {
        let _ = card.set_focus();
    }

    Ok(())
}

/// Whether the enlarged capture is visible now.
#[tauri::command]
pub async fn toggle_capture_zoom(app: AppHandle) -> Result<bool> {
    if popups::is_visible(&app, Popup::CaptureZoom) {
        hide_capture_zoom(app)?;
        return Ok(false);
    }

    let (_, screen) = popups::main_screen(&app)?;
    let size = app.state::<LatestCapture>().size();
    let window = popups::open(&app, Popup::CaptureZoom, screen.capture_zoom(size), &[])?;

    popups::refresh(&app, Popup::CaptureZoom)?;
    popups::show(&window)?;
    Ok(true)
}

#[tauri::command]
pub async fn show_image_editor(app: AppHandle) -> Result<()> {
    let (_, screen) = popups::main_screen(&app)?;
    let window = popups::open(&app, Popup::ImageEditor, screen.image_editor(), &[])?;

    popups::refresh(&app, Popup::ImageEditor)?;
    popups::show(&window)
}

/// Runs on the main thread, without a detour, so that it closes at once.
#[tauri::command]
pub fn hide_image_editor(app: AppHandle) -> Result<()> {
    popups::hide(&app, Popup::ImageEditor)
}
