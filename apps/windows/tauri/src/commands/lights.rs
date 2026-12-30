use pane_core::lights::{LightId, LightPreset, LightScan};
use pane_core::{presets, Result};

use crate::hardware::LIGHTS;
use crate::services::lights::lights;
use crate::settings::settings;

#[tauri::command]
pub async fn list_lights() -> Result<LightScan> {
    LIGHTS.run(|| Ok(lights().scan())).await
}

/// Returns what did not work when the light only partly followed.
#[tauri::command]
pub async fn set_light(
    id: LightId,
    r: u8,
    g: u8,
    b: u8,
    brightness: f64,
) -> Result<Option<String>> {
    LIGHTS
        .run(move || lights().set(&id, (r, g, b), brightness))
        .await
}

#[tauri::command]
pub async fn turn_off_light(id: LightId) -> Result<()> {
    LIGHTS.run(move || lights().turn_off(&id).map(drop)).await
}

#[tauri::command]
pub async fn get_light_presets() -> Result<Vec<LightPreset>> {
    Ok(settings().light_presets.get())
}

#[tauri::command]
pub async fn save_light_preset(preset: LightPreset) -> Result<Vec<LightPreset>> {
    let preset = preset.validated()?;

    LIGHTS
        .run(|| {
            settings()
                .light_presets
                .update(|saved| presets::upsert(saved, preset))
        })
        .await
}

#[tauri::command]
pub async fn delete_light_preset(name: String) -> Result<Vec<LightPreset>> {
    LIGHTS
        .run(move || {
            settings()
                .light_presets
                .update(|saved| presets::remove(saved, &name))
        })
        .await
}

/// Returns one entry per light, with the error if it failed.
#[tauri::command]
pub async fn apply_light_preset(name: String) -> Result<Vec<(LightId, Option<String>)>> {
    LIGHTS
        .run(move || {
            let presets = settings().light_presets.get();
            let outcomes = lights().apply(presets::find(&presets, &name)?);

            Ok(outcomes
                .into_iter()
                .map(|(id, outcome)| (id, outcome.err().map(|e| e.message)))
                .collect())
        })
        .await
}
