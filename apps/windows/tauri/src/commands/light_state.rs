//! Persistent per-light state + restore-on-wake.
//!
//! Each apply command records its outcome here so that on:
//!
//! - app restart: the UI seeds its color/brightness from the last value
//!   (no more falling back to white).
//! - system wake from sleep: the OS-level power notification fires
//!   `restore_all()`, which re-applies every persisted state so devices
//!   that power-cycled during sleep (notably the DX Light strip over USB)
//!   come back to the user's last selection instead of the firmware default.
//!
//! Storage: `lights.json`, see [`pane_core::settings`].

use pane_core::lights::{LightState, LightStates};
use pane_core::Result;
use std::collections::HashSet;

use crate::hardware::LIGHTS;
use crate::settings::settings;

/// Record the result of an apply for the given light id.
pub fn record(key: impl Into<String>, state: LightState) {
    settings().light_states.update_even_if_unsaved(|states| {
        states.insert(key.into(), state);
    });
}

/// Mark a light off without forgetting its last color.
pub fn record_off(key: impl Into<String>) {
    settings()
        .light_states
        .update_even_if_unsaved(|states| states.entry(key.into()).or_default().turn_off());
}

/// Snapshot the current state map.
pub fn snapshot() -> LightStates {
    settings().light_states.get()
}

// ── Restore ──────────────────────────────────────────────────────────────────

/// Re-apply every persisted state. Used on system wake.
///
/// Each apply is best-effort: a device that's disconnected at restore time
/// just logs an error and we move on. A subsequent manual Apply or another
/// wake cycle will retry.
pub async fn restore_all() -> Vec<(String, Result<()>)> {
    use crate::commands::{dx_light, dynamic_lighting, lighting};

    let states = snapshot();
    let mut results = Vec::with_capacity(states.len());

    for (key, st) in states {
        let outcome = if let Some(device_id) = key.strip_prefix("dynamic:") {
            dynamic_lighting::apply_dynamic_lighting_persist(
                device_id.to_string(),
                st.r,
                st.g,
                st.b,
                st.brightness,
            )
            .await
            .map(|_| ())
        } else if key == "msi" {
            lighting::apply_msi_lighting_inner(st.r, st.g, st.b, st.brightness)
        } else if key == "dxlight" {
            if st.on {
                dx_light::apply_dx_light_inner(st.r, st.g, st.b, st.brightness)
            } else {
                dx_light::dx_light_off_inner()
            }
        } else {
            Err(format!("Unknown light kind for key '{key}'").into())
        };

        results.push((key, outcome));
    }

    results
}

/// Temporarily turn off all known lights before system sleep without changing
/// persisted user intent. Wake restore uses the saved state to bring them back.
pub async fn turn_all_off_for_sleep() -> Vec<(String, Result<()>)> {
    use crate::commands::{dx_light, dynamic_lighting, lighting};

    let mut keys: HashSet<String> = snapshot().keys().cloned().collect();
    let mut results = Vec::new();

    match dynamic_lighting::list_dynamic_lighting_devices().await {
        Ok(devices) => {
            keys.extend(
                devices
                    .into_iter()
                    .map(|device| format!("dynamic:{}", device.id)),
            );
        }
        Err(e) => results.push(("dynamic:scan".to_string(), Err(e))),
    }

    match lighting::find_msi_lighting() {
        Ok(presence) if presence.present => {
            keys.insert("msi".to_string());
        }
        Ok(_) => {}
        Err(e) => results.push(("msi:scan".to_string(), Err(e))),
    }

    match dx_light::find_dx_light() {
        Ok(presence) if presence.present => {
            keys.insert("dxlight".to_string());
        }
        Ok(_) => {}
        Err(e) => results.push(("dxlight:scan".to_string(), Err(e))),
    }

    let mut keys: Vec<String> = keys.into_iter().collect();
    keys.sort();

    for key in keys {
        let outcome = if let Some(device_id) = key.strip_prefix("dynamic:") {
            dynamic_lighting::write_dynamic_lighting(device_id.to_string(), 0, 0, 0, 0.0)
                .await
                .map(|_| ())
        } else if key == "msi" {
            lighting::write_msi_lighting(0, 0, 0, 0.0)
        } else if key == "dxlight" {
            dx_light::write_dx_light_off()
        } else {
            Err(format!("Unknown light kind for key '{key}'").into())
        };

        results.push((key, outcome));
    }

    results
}

// ── Tauri commands ────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn get_light_states() -> Result<LightStates> {
    LIGHTS.run(|| Ok(snapshot())).await
}

/// Manual restore — useful for a "Restore" button or for debugging the
/// wake-from-sleep path without actually sleeping the machine.
#[tauri::command]
pub async fn restore_all_lights() -> Result<Vec<(String, Option<String>)>> {
    Ok(restore_all()
        .await
        .into_iter()
        .map(|(k, r)| (k, r.err().map(|e| e.message)))
        .collect())
}

/// Manual probe for the suspend path without putting the machine to sleep.
#[tauri::command]
pub async fn turn_all_lights_off_for_sleep() -> Result<Vec<(String, Option<String>)>> {
    Ok(turn_all_off_for_sleep()
        .await
        .into_iter()
        .map(|(k, r)| (k, r.err().map(|e| e.message)))
        .collect())
}
