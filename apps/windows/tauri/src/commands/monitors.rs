use pane_core::display::{MonitorControl, MonitorInfo, MonitorPreset, MonitorPresetResult};
use pane_core::{presets, Result};

use crate::hardware::MONITORS;
use crate::services::monitors::monitors;
use crate::settings::settings;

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
pub async fn save_monitor_preset(name: String) -> Result<Vec<MonitorPreset>> {
    MONITORS
        .run(move || {
            let preset = monitors().preset(&name)?;

            settings()
                .monitor_presets
                .update(|saved| presets::upsert(saved, preset))
        })
        .await
}

#[tauri::command]
pub async fn delete_monitor_preset(name: String) -> Result<Vec<MonitorPreset>> {
    MONITORS
        .run(move || {
            settings()
                .monitor_presets
                .update(|saved| presets::remove(saved, &name))
        })
        .await
}

#[tauri::command]
pub async fn apply_monitor_preset(name: String) -> Result<MonitorPresetResult> {
    MONITORS
        .run(move || {
            let presets = settings().monitor_presets.get();
            Ok(monitors().apply(presets::find(&presets, &name)?))
        })
        .await
}
