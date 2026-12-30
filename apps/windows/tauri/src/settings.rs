//! Where the app keeps its settings; see [`pane_core::settings`].

use std::sync::OnceLock;

use pane_core::settings::Settings;
use tauri::{AppHandle, Manager};

static SETTINGS: OnceLock<Settings> = OnceLock::new();

/// Read the settings. The folders belong to the app identifier, so the dev and
/// production apps do not share them.
pub fn open(app: &AppHandle) -> tauri::Result<()> {
    let folder = app.path().app_config_dir()?;
    let old_folder = app.path().app_local_data_dir().ok();

    SETTINGS.get_or_init(|| Settings::open(&folder, old_folder.as_deref()));
    Ok(())
}

/// A page can call a command before setup has opened the settings, so wait.
pub fn settings() -> &'static Settings {
    SETTINGS.wait()
}
