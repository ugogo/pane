//! Pictures of the main screen.

use std::thread;
use std::time::Duration;

use image::RgbaImage;
use pane_core::{Error, Result};
use xcap::Monitor;

pub fn primary_monitor() -> Result<Monitor> {
    Monitor::all()
        .map_err(Error::failed)?
        .into_iter()
        .find(|monitor| monitor.is_primary().unwrap_or(false))
        .ok_or_else(|| "There is no main screen.".into())
}

/// A picture of the main screen.
///
/// It fails with `DXGI_ERROR_DEVICE_REMOVED` just after a reset of the GPU: a
/// driver update, the end of sleep, or a change of GPU. Windows is ready again
/// in a fraction of a second, so look for the screen anew and retry.
pub fn capture() -> Result<RgbaImage> {
    const ATTEMPTS: u32 = 4;
    const WAIT: Duration = Duration::from_millis(150);

    let take = || primary_monitor()?.capture_image().map_err(Error::failed);
    let mut attempt = 1;

    loop {
        match take() {
            Ok(image) => return Ok(image),
            Err(_) if attempt < ATTEMPTS => thread::sleep(WAIT * attempt),
            Err(error) => {
                return Err(format!(
                    "Could not capture the screen. The graphics card may have just restarted: try again in a moment. ({error})"
                )
                .into())
            }
        }

        attempt += 1;
    }
}
