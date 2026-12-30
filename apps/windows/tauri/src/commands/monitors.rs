use pane_core::display::{MonitorControl, MonitorInfo, MonitorPreset, MonitorPresetResult};
use pane_core::presets::Undo;
use pane_core::Result;
use tauri::AppHandle;

use crate::hardware::MONITORS;
use crate::services::monitors::{apply_preset, monitors};
use crate::settings::settings;
use crate::tray;

static UNDO: Undo<MonitorPreset> = Undo::new();

#[tauri::command]
pub async fn list_monitors() -> Result<Vec<MonitorInfo>> {
    MONITORS.run(|| Ok(monitors().scan())).await
}

#[tauri::command]
pub async fn set_monitor(id: String, control: MonitorControl, value: u16) -> Result<()> {
    MONITORS
        .run(move || monitors().set(&id, control, value))
        .await
}

#[tauri::command]
pub async fn get_monitor_presets() -> Result<Vec<MonitorPreset>> {
    Ok(settings().monitor_presets.get())
}

/// Saves the current values under a name.
#[tauri::command]
pub async fn save_monitor_preset(app: AppHandle, name: String) -> Result<Vec<MonitorPreset>> {
    let presets = MONITORS
        .run(move || {
            let preset = monitors().preset(&name)?;

            UNDO.save(&settings().monitor_presets, preset)
        })
        .await?;

    tray::refresh(&app);
    Ok(presets)
}

#[tauri::command]
pub async fn delete_monitor_preset(app: AppHandle, name: String) -> Result<Vec<MonitorPreset>> {
    let presets = MONITORS
        .run(move || UNDO.delete(&settings().monitor_presets, &name))
        .await?;

    tray::refresh(&app);
    Ok(presets)
}

/// Takes back the last deletion or replacement of this preset.
#[tauri::command]
pub async fn restore_monitor_preset(app: AppHandle, name: String) -> Result<Vec<MonitorPreset>> {
    let presets = MONITORS
        .run(move || UNDO.restore(&settings().monitor_presets, &name))
        .await?;

    tray::refresh(&app);
    Ok(presets)
}

#[tauri::command]
pub async fn apply_monitor_preset(name: String) -> Result<MonitorPresetResult> {
    MONITORS.run(move || apply_preset(&name)).await
}
