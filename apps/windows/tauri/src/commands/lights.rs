use pane_core::lights::{LightChange, LightId, LightPreset, LightScan, LightState};
use pane_core::presets::{self, Deleted};
use pane_core::Result;
use serde::Serialize;
use tauri::AppHandle;

use crate::hardware::LIGHTS;
use crate::services::lights::{apply_preset, lights};
use crate::settings::settings;
use crate::tray;

static DELETED: Deleted<LightPreset> = Deleted::new();

/// What a preset did to one light: it has a new state, or an error.
#[derive(Serialize)]
pub struct LightPresetResult {
    pub id: LightId,
    pub state: Option<LightState>,
    pub error: Option<String>,
    /// What did not work, when the light only partly followed.
    pub warning: Option<String>,
}

impl LightPresetResult {
    fn new(id: LightId, outcome: Result<LightChange>) -> Self {
        match outcome {
            Ok(LightChange { state, warning }) => Self {
                id,
                state: Some(state),
                error: None,
                warning,
            },
            Err(e) => Self {
                id,
                state: None,
                error: Some(e.message),
                warning: None,
            },
        }
    }
}

#[tauri::command]
pub async fn list_lights() -> Result<LightScan> {
    LIGHTS.run(|| Ok(lights().scan())).await
}

#[tauri::command]
pub async fn set_light(id: LightId, r: u8, g: u8, b: u8, brightness: f64) -> Result<LightChange> {
    LIGHTS
        .run(move || lights().set(&id, (r, g, b), brightness))
        .await
}

#[tauri::command]
pub async fn turn_off_light(id: LightId) -> Result<LightChange> {
    LIGHTS.run(move || lights().turn_off(&id)).await
}

#[tauri::command]
pub async fn get_light_presets() -> Result<Vec<LightPreset>> {
    Ok(settings().light_presets.get())
}

/// Saves the current state of the lights under a name.
#[tauri::command]
pub async fn save_light_preset(app: AppHandle, name: String) -> Result<Vec<LightPreset>> {
    let presets = LIGHTS
        .run(move || {
            let preset = lights().preset(&name)?;

            settings()
                .light_presets
                .update(|saved| presets::upsert(saved, preset))
        })
        .await?;

    tray::refresh(&app);
    Ok(presets)
}

#[tauri::command]
pub async fn delete_light_preset(app: AppHandle, name: String) -> Result<Vec<LightPreset>> {
    let presets = LIGHTS
        .run(move || DELETED.delete(&settings().light_presets, &name))
        .await?;

    tray::refresh(&app);
    Ok(presets)
}

/// Takes the last deletion of this preset back.
#[tauri::command]
pub async fn restore_light_preset(app: AppHandle, name: String) -> Result<Vec<LightPreset>> {
    let presets = LIGHTS
        .run(move || DELETED.restore(&settings().light_presets, &name))
        .await?;

    tray::refresh(&app);
    Ok(presets)
}

#[tauri::command]
pub async fn apply_light_preset(name: String) -> Result<Vec<LightPresetResult>> {
    LIGHTS
        .run(move || {
            Ok(apply_preset(&name)?
                .into_iter()
                .map(|(id, outcome)| LightPresetResult::new(id, outcome))
                .collect())
        })
        .await
}
