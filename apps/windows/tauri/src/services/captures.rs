//! Takes captures, and gives them to other apps.

use std::borrow::Cow;
use std::path::PathBuf;
use std::sync::Mutex;
use std::thread;

use pane_core::capture::{cut_area, Capture, Captures, CropArea, View};
use pane_core::{capture_files, Error, ErrorCode, Result};
use tauri::{AppHandle, Manager};

use crate::platform::{clock, explorer, screen};
use crate::settings::settings;

pub fn captures() -> &'static Captures {
    static CAPTURES: Captures = Captures::new();

    &CAPTURES
}

/// Returns the number of the capture.
fn keep(capture: Capture) -> u64 {
    let capture = captures().keep(capture);
    let id = capture.id();

    // It takes the longest, so have it ready before the user asks for it.
    thread::spawn(move || capture.view(View::Zoom));
    id
}

/// Returns the number of the capture.
pub fn take_screen() -> Result<u64> {
    Ok(keep(Capture::new(screen::capture()?)))
}

/// The area is in physical pixels of the main screen. Returns the number of the
/// capture.
pub fn take_area(x: i32, y: i32, width: u32, height: u32) -> Result<u64> {
    let image = cut_area(&screen::capture()?, x, y, width, height)?;
    Ok(keep(Capture::new(image)))
}

/// Returns the number of the new capture.
pub fn crop(session: u64, crop: CropArea) -> Result<u64> {
    Ok(keep(captures().edited(session)?.with_crop(crop)?))
}

/// Returns the number of the new capture.
pub fn replace(png: &[u8]) -> Result<u64> {
    Ok(keep(Capture::from_png(png)?))
}

pub fn copy(id: u64) -> Result<()> {
    let image = captures().find(id)?.pixels();

    arboard::Clipboard::new()
        .and_then(|mut clipboard| {
            clipboard.set_image(arboard::ImageData {
                width: image.width() as usize,
                height: image.height() as usize,
                bytes: Cow::Owned(image.into_raw()),
            })
        })
        .map_err(Error::failed)
}

/// The file that was saved last, for [`show_saved`].
static SAVED: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn save(app: &AppHandle, id: u64) -> Result<()> {
    let png = captures().find(id)?.png()?;
    let path = capture_files::save(&folder(app)?, clock::now(), &png)?;
    *SAVED.lock().unwrap() = Some(path);
    Ok(())
}

/// Shows the last saved file in Explorer.
pub fn show_saved() -> Result<()> {
    let saved = SAVED.lock().unwrap().clone();

    match saved {
        Some(path) if path.exists() => explorer::show_file(&path),
        _ => Err(Error::new(ErrorCode::NotFound, "The file is gone.")),
    }
}

/// Where captures are saved.
pub fn folder(app: &AppHandle) -> Result<PathBuf> {
    match settings().capture_files.get().folder {
        Some(folder) => Ok(folder),
        None => app.path().desktop_dir().map_err(Error::failed),
    }
}

/// `None` is the desktop.
pub fn change_folder(folder: Option<PathBuf>) -> Result<()> {
    settings()
        .capture_files
        .update(|saved| saved.folder = folder)
        .map(drop)
}
