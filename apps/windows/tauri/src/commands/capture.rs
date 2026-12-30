use pane_core::capture::{Capture, CropArea, View};
use pane_core::{Error, ErrorCode, Result};
use serde::Serialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;

use crate::capture_images::url;
use crate::hardware::CAPTURE;
use crate::popups::{self, Popup};
use crate::services::captures::{self, captures};

/// The size is that of the capture: the image can be smaller.
#[derive(Serialize)]
pub struct CaptureImage {
    pub url: String,
    pub width: u32,
    pub height: u32,
}

impl CaptureImage {
    fn new(capture: &Capture, view: View) -> Self {
        let (width, height) = capture.size();

        Self {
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

#[tauri::command]
pub fn take_latest_capture() -> Option<CaptureImage> {
    let capture = captures().latest().ok()?;
    Some(CaptureImage::new(&capture, View::Card))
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

/// Only crops, so the user can still change the crop later.
#[tauri::command]
pub async fn commit_latest_capture_edit(
    app: AppHandle,
    session_id: u64,
    crop: CropArea,
) -> Result<()> {
    captures::crop(session_id, crop)?;
    popups::hide(&app, Popup::ImageEditor)?;
    popups::refresh(&app, Popup::CapturePreview)
}

/// Replaces the latest capture with this PNG, from the editor.
#[tauri::command]
pub async fn replace_latest_capture_with_edit(app: AppHandle, request: Request<'_>) -> Result<()> {
    let InvokeBody::Raw(png) = request.body() else {
        return Err(Error::new(ErrorCode::InvalidInput, "This is not an image."));
    };
    let png = png.clone();

    CAPTURE.run(move || captures::replace(&png)).await?;
    popups::refresh(&app, Popup::CapturePreview)
}

#[tauri::command]
pub async fn copy_latest_capture_to_clipboard() -> Result<()> {
    CAPTURE.run(captures::copy).await
}

#[tauri::command]
pub async fn save_latest_capture_to_desktop(app: AppHandle) -> Result<String> {
    CAPTURE.run(move || captures::save_to_desktop(&app)).await
}
