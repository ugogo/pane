use pane_core::capture::{Capture, CaptureOptions, CropArea, View};
use pane_core::editor::EditorSettings;
use pane_core::{Error, ErrorCode, Result};
use serde::Serialize;
use tauri::async_runtime::spawn_blocking;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::capture_images::url;
use crate::hardware::CAPTURE;
use crate::services::capture_flow;
use crate::services::captures::{self, captures};
use crate::settings::settings;

/// The size is that of the capture: the image can be smaller.
#[derive(Serialize)]
pub struct CaptureImage {
    pub id: u64,
    pub url: String,
    pub width: u32,
    pub height: u32,
    /// What did not work, such as copying it.
    pub problem: Option<String>,
}

impl CaptureImage {
    fn new(capture: &Capture, view: View) -> Self {
        let (width, height) = capture.size();

        Self {
            id: capture.id(),
            url: url(capture, view),
            width,
            height,
            problem: capture_flow::problem_with(capture.id()),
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
pub async fn save_capture(app: AppHandle, id: u64) -> Result<()> {
    CAPTURE.run(move || captures::save(&app, id)).await
}

/// Shows the file that was saved last in Explorer.
#[tauri::command]
pub async fn show_saved_capture() -> Result<()> {
    CAPTURE.run(captures::show_saved).await
}

#[tauri::command]
pub fn get_capture_options() -> CaptureOptions {
    settings().capture_options.get()
}

#[tauri::command]
pub fn set_capture_options(options: CaptureOptions) -> Result<CaptureOptions> {
    settings().capture_options.update(|saved| *saved = options)
}

/// How the editor was left.
#[tauri::command]
pub fn get_editor_settings() -> EditorSettings {
    settings().editor.get()
}

#[tauri::command]
pub fn save_editor_settings(settings: EditorSettings) -> Result<()> {
    crate::settings::settings()
        .editor
        .update(|saved| *saved = settings)
        .map(drop)
}

/// Where captures are saved.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureFolder {
    pub path: String,
    pub is_desktop: bool,
}

#[tauri::command]
pub async fn get_capture_folder(app: AppHandle) -> Result<CaptureFolder> {
    Ok(CaptureFolder {
        path: captures::folder(&app)?.to_string_lossy().into_owned(),
        is_desktop: settings().capture_files.get().folder.is_none(),
    })
}

/// Lets the user choose a folder. Nothing changes when they cancel.
#[tauri::command]
pub async fn choose_capture_folder(app: AppHandle, window: WebviewWindow) -> Result<CaptureFolder> {
    let picker = app
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Save captures in")
        .set_directory(captures::folder(&app)?);

    let folder = spawn_blocking(move || picker.blocking_pick_folder())
        .await
        .map_err(Error::failed)?;

    if let Some(folder) = folder {
        captures::change_folder(Some(folder.into_path().map_err(Error::failed)?))?;
    }

    get_capture_folder(app).await
}

#[tauri::command]
pub async fn save_captures_to_desktop(app: AppHandle) -> Result<CaptureFolder> {
    captures::change_folder(None)?;
    get_capture_folder(app).await
}
