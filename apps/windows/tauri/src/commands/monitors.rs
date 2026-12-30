use pane_core::display::{MonitorControl, MonitorInfo, MonitorPreset, MonitorPresetResult};
use pane_core::presets::{self, Deleted};
use pane_core::Result;

use crate::hardware::MONITORS;
use crate::services::monitors::monitors;
use crate::settings::settings;

static DELETED: Deleted<MonitorPreset> = Deleted::new();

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
        .run(move || DELETED.delete(&settings().monitor_presets, &name))
        .await
}

/// Takes the last deletion of this preset back.
#[tauri::command]
pub async fn restore_monitor_preset(name: String) -> Result<Vec<MonitorPreset>> {
    MONITORS
        .run(move || DELETED.restore(&settings().monitor_presets, &name))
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
