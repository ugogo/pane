//! Takes captures, and gives them to other apps.

use std::borrow::Cow;
use std::time::{SystemTime, UNIX_EPOCH};
use std::{fs, thread};

use pane_core::capture::{cut_area, Capture, Captures, CropArea, View};
use pane_core::{Error, Result};
use tauri::{AppHandle, Manager};

use crate::platform::screen;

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

pub fn take_screen() -> Result<()> {
    keep(Capture::new(screen::capture()?));
    Ok(())
}

/// The area is in physical pixels of the main screen.
pub fn take_area(x: i32, y: i32, width: u32, height: u32) -> Result<()> {
    let image = cut_area(&screen::capture()?, x, y, width, height)?;
    keep(Capture::new(image));
    Ok(())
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

/// Returns the path of the new file.
pub fn save_to_desktop(app: &AppHandle, id: u64) -> Result<String> {
    let png = captures().find(id)?.png()?;
    let desktop = app.path().desktop_dir().map_err(Error::failed)?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(Error::failed)?;
    let path = desktop.join(format!("pane-capture-{}.png", now.as_secs()));

    fs::write(&path, png).map_err(Error::failed)?;
    Ok(path.to_string_lossy().into_owned())
}
