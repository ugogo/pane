use pane_core::capture::{Capture, CropArea, View};
use pane_core::{Error, ErrorCode, Result};
use serde::Serialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;

use crate::capture_images::url;
use crate::hardware::CAPTURE;
use crate::services::capture_flow;
use crate::services::captures::{self, captures};

/// The size is that of the capture: the image can be smaller.
#[derive(Serialize)]
pub struct CaptureImage {
    pub id: u64,
    pub url: String,
    pub width: u32,
    pub height: u32,
}

impl CaptureImage {
    fn new(capture: &Capture, view: View) -> Self {
        let (width, height) = capture.size();

        Self {
            id: capture.id(),
            url: url(capture, view),
            width,
            height,
        }
    }
}

/// The size is that of the image: the capture is the crop.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureEdit {
    pub session_id: u64,
    pub url: String,
    pub width: u32,
    pub height: u32,
    pub crop: CropArea,
}

/// Fails with the reason when the last capture failed. `None` before the first one.
#[tauri::command]
pub fn take_latest_capture() -> Result<Option<CaptureImage>> {
    let capture = capture_flow::shown_in_preview()?;
    Ok(capture.map(|capture| CaptureImage::new(&capture, View::Card)))
}

#[tauri::command]
pub fn take_latest_capture_full() -> Result<CaptureImage> {
    let capture = captures().latest()?;
    Ok(CaptureImage::new(&capture, View::Zoom))
}

#[tauri::command]
pub fn take_latest_capture_edit() -> Result<CaptureEdit> {
    let (session_id, capture) = captures().edit()?;
    let (width, height) = capture.original_size();

    Ok(CaptureEdit {
        session_id,
        url: url(&capture, View::Editor),
        width,
        height,
        crop: capture.crop(),
    })
}

/// Only crops, so the user can still change the crop later. Returns the number of
/// the new capture.
#[tauri::command]
pub async fn commit_latest_capture_edit(session_id: u64, crop: CropArea) -> Result<u64> {
    captures::crop(session_id, crop)
}

/// Replaces the latest capture with this PNG, from the editor. Returns the number
/// of the new capture.
#[tauri::command]
pub async fn replace_latest_capture_with_edit(request: Request<'_>) -> Result<u64> {
    let InvokeBody::Raw(png) = request.body() else {
        return Err(Error::new(ErrorCode::InvalidInput, "This is not an image."));
    };

    let png = png.clone();
    CAPTURE.run(move || captures::replace(&png)).await
}

/// Closes the editor and shows the saved edit in the preview. With a number, that
/// capture is copied first. The editor stays open when this fails.
#[tauri::command]
pub async fn finish_edit(app: AppHandle, copy: Option<u64>) -> Result<()> {
    capture_flow::finish_edit(&app, copy).await
}

/// By number, so that a newer capture never takes the place of the one in view.
#[tauri::command]
pub async fn copy_capture_to_clipboard(id: u64) -> Result<()> {
    CAPTURE.run(move || captures::copy(id)).await
}

#[tauri::command]
pub async fn save_capture_to_desktop(app: AppHandle, id: u64) -> Result<String> {
    CAPTURE
        .run(move || captures::save_to_desktop(&app, id))
        .await
}
