use pane_core::{Error, Result};
use tauri::AppHandle;

use crate::popups::{self, Popup};
use crate::services::{accents, capture_flow};

/// Loads the popups in the background, so that the first use of each is fast.
#[tauri::command]
pub async fn prepare_popups(app: AppHandle) -> Result<()> {
    capture_flow::prepare(&app)?;
    accents::prepare(&app);
    Ok(())
}

#[tauri::command]
pub async fn capture_fullscreen(app: AppHandle) -> Result<()> {
    capture_flow::take_screen_behind_pane(&app).await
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
    capture_flow::take_area(&app, (x, y, width, height)).await
}

#[tauri::command]
pub async fn show_area_selector(app: AppHandle) -> Result<()> {
    capture_flow::select_area(&app)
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

/// The page has drawn the capture and is about to slide it in.
#[tauri::command]
pub async fn preview_ready(app: AppHandle) -> Result<()> {
    capture_flow::show_card(&app)
}

#[tauri::command]
pub async fn hide_capture_preview(app: AppHandle) -> Result<()> {
    capture_flow::hide_preview(&app)
}

/// Whether the preview is visible now. Fails when there is no capture yet.
#[tauri::command]
pub async fn toggle_capture_preview(app: AppHandle) -> Result<bool> {
    capture_flow::toggle_preview(&app)
}

/// Runs on the main thread, without a detour, so that it closes at once.
#[tauri::command]
pub fn hide_capture_zoom(app: AppHandle) -> Result<()> {
    capture_flow::hide_zoom(&app)
}

/// Whether the enlarged capture is visible now.
#[tauri::command]
pub async fn toggle_capture_zoom(app: AppHandle) -> Result<bool> {
    capture_flow::toggle_zoom(&app)
}

#[tauri::command]
pub async fn show_image_editor(app: AppHandle) -> Result<()> {
    capture_flow::open_editor(&app)
}

/// Runs on the main thread, without a detour, so that it closes at once.
#[tauri::command]
pub fn hide_image_editor(app: AppHandle) -> Result<()> {
    popups::hide(&app, Popup::ImageEditor)
}
