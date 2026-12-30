//! Persistent presets for lighting devices.
//!
//! Light presets are separate from DDC/CI monitor presets: they target Pane's
//! lighting keys (`msi`, `dxlight`, and `dynamic:{device_id}`) and persist under
//! `app_config_dir`, so dev/prod app identifiers keep independent preset lists.

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use pane_core::lights::{Preset, Target};
use pane_core::{presets, store};
use tauri::{AppHandle, Manager};

use crate::hardware::LIGHTS;

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("light-presets.json"))
}

fn load(app: &AppHandle) -> Result<Vec<Preset>, String> {
    Ok(store::load(&path(app)?).unwrap_or_default())
}

fn update(app: &AppHandle, change: impl FnOnce(&mut Vec<Preset>)) -> Result<Vec<Preset>, String> {
    let mut saved = load(app)?;
    change(&mut saved);
    store::save(&path(app)?, &saved)?;
    Ok(saved)
}

#[derive(Clone, Debug, PartialEq)]
enum TargetMatch {
    Dynamic(String),
    Msi,
    DxLight,
    Unknown,
}

fn match_target(key: &str) -> TargetMatch {
    if let Some(device_id) = key.strip_prefix("dynamic:") {
        return TargetMatch::Dynamic(device_id.to_string());
    }
    if key == "msi" {
        return TargetMatch::Msi;
    }
    if key == "dxlight" {
        return TargetMatch::DxLight;
    }
    TargetMatch::Unknown
}

async fn connected_dynamic_ids() -> Result<HashSet<String>, String> {
    crate::commands::dynamic_lighting::list_dynamic_lighting_devices()
        .await
        .map(|devices| devices.into_iter().map(|device| device.id).collect())
}

async fn apply_target(target: Target) -> Result<(), String> {
    match match_target(&target.key) {
        TargetMatch::Dynamic(device_id) => {
            let connected = connected_dynamic_ids().await?;
            if !connected.contains(&device_id) {
                return Err("not connected".into());
            }
            let brightness = if target.on { target.brightness } else { 0.0 };
            crate::commands::dynamic_lighting::apply_dynamic_lighting_persist(
                device_id, target.r, target.g, target.b, brightness,
            )
            .await
            .map(|_| ())
        }
        TargetMatch::Msi => {
            let presence = crate::commands::lighting::find_msi_lighting()?;
            if !presence.present {
                return Err("not connected".into());
            }
            let brightness = if target.on { target.brightness } else { 0.0 };
            crate::commands::lighting::apply_msi_lighting_inner(
                target.r, target.g, target.b, brightness,
            )
        }
        TargetMatch::DxLight => {
            let presence = crate::commands::dx_light::find_dx_light()?;
            if !presence.present {
                return Err("not connected".into());
            }
            if target.on {
                crate::commands::dx_light::apply_dx_light_inner(
                    target.r,
                    target.g,
                    target.b,
                    target.brightness,
                )
            } else {
                crate::commands::dx_light::dx_light_off_inner()
            }
        }
        TargetMatch::Unknown => Err(format!("unknown light key '{}'", target.key)),
    }
}

#[tauri::command]
pub async fn get_light_presets(app: AppHandle) -> Result<Vec<Preset>, String> {
    LIGHTS.run(move || load(&app)).await
}

#[tauri::command]
pub async fn save_light_preset(app: AppHandle, preset: Preset) -> Result<Vec<Preset>, String> {
    let preset = preset.validated()?;

    LIGHTS
        .run(move || update(&app, |saved| presets::upsert(saved, preset)))
        .await
}

#[tauri::command]
pub async fn delete_light_preset(app: AppHandle, name: String) -> Result<Vec<Preset>, String> {
    LIGHTS
        .run(move || update(&app, |saved| presets::remove(saved, &name)))
        .await
}

#[tauri::command]
pub async fn apply_light_preset(
    app: AppHandle,
    name: String,
) -> Result<Vec<(String, Option<String>)>, String> {
    let preset = presets::find(&load(&app)?, &name)?.clone();

    let mut results = Vec::with_capacity(preset.targets.len());
    for target in preset.targets {
        let key = target.key.clone();
        let error = apply_target(target).await.err();
        results.push((key, error));
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_target_keys() {
        assert_eq!(
            match_target("dynamic:keyboard-1"),
            TargetMatch::Dynamic("keyboard-1".to_string())
        );
        assert_eq!(match_target("msi"), TargetMatch::Msi);
        assert_eq!(match_target("dxlight"), TargetMatch::DxLight);
        assert_eq!(match_target("unknown"), TargetMatch::Unknown);
    }
}
