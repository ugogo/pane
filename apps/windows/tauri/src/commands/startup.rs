use std::sync::atomic::{AtomicBool, Ordering};

use pane_core::startup::{old_run_command, run_command, starts_hidden};
use pane_core::{Error, Result};
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::commands::metrics::StartTime;
use crate::settings::settings;
use crate::tray;

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE_NAME: &str = "Pane";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupResult {
    pub enabled: bool,
    pub detail: String,
}

#[tauri::command]
pub fn set_run_at_startup(enabled: bool) -> Result<StartupResult> {
    apply(enabled)?;
    Ok(StartupResult {
        enabled,
        detail: if enabled {
            "Startup entry written to HKCU\\…\\Run.".into()
        } else {
            "Startup entry removed from HKCU\\…\\Run.".into()
        },
    })
}

#[tauri::command]
pub fn get_run_at_startup() -> Result<bool> {
    is_enabled()
}

/// The page is ready. Shows the window, unless Windows started Pane at sign-in.
#[tauri::command]
pub async fn main_window_ready(app: AppHandle) -> Result<()> {
    static IS_STARTED: AtomicBool = AtomicBool::new(false);

    app.state::<StartTime>().page_ready();

    let version = app.package_info().version.to_string();
    let is_first = !IS_STARTED.swap(true, Ordering::Relaxed);

    if !is_first || !starts_hidden(std::env::args(), &version, &settings().last_run) {
        tray::show_main_window(&app);
    }

    Ok(())
}

/// Lets Pane start hidden when an older version wrote the startup entry.
pub fn update_entry() -> Result<()> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let exe = std::env::current_exe().map_err(Error::failed)?;

    let entry = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(RUN_KEY)
        .and_then(|key| key.get_value::<String, _>(RUN_VALUE_NAME));

    if entry.is_ok_and(|entry| entry == old_run_command(&exe)) {
        apply(true)?;
    }

    Ok(())
}

#[cfg(windows)]
fn apply(enabled: bool) -> Result<()> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu.create_subkey(RUN_KEY).map_err(Error::failed)?;

    if enabled {
        let exe = std::env::current_exe().map_err(Error::failed)?;
        key.set_value(RUN_VALUE_NAME, &run_command(&exe))
            .map_err(Error::failed)?;
    } else {
        // Ignore "not found" — deleting a non-existent value is a no-op.
        let _ = key.delete_value(RUN_VALUE_NAME);
    }

    Ok(())
}

#[cfg(windows)]
fn is_enabled() -> Result<bool> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu.open_subkey(RUN_KEY).map_err(Error::failed)?;
    Ok(key.get_value::<String, _>(RUN_VALUE_NAME).is_ok())
}

#[cfg(not(windows))]
fn apply(_enabled: bool) -> Result<()> {
    Err("Startup registry probe is only implemented on Windows.".into())
}

#[cfg(not(windows))]
fn is_enabled() -> Result<bool> {
    Err("Startup registry probe is only implemented on Windows.".into())
}
