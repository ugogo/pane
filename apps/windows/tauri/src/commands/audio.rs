use pane_core::audio::{AudioDevice, AudioDirection, Volume};
use pane_core::Result;
use tauri::AppHandle;

use crate::hardware::AUDIO;
use crate::platform::audio;
use crate::settings::settings;
use crate::tray;

#[tauri::command]
pub async fn list_audio_devices(direction: AudioDirection) -> Result<Vec<AudioDevice>> {
    AUDIO.run(move || audio::devices(direction)).await
}

/// Whether the device plays or records is part of its id.
#[tauri::command]
pub async fn set_default_audio_device(device_id: String) -> Result<()> {
    AUDIO.run(move || audio::set_default(&device_id)).await
}

/// The ids of the devices that come first in the lists.
#[tauri::command]
pub fn get_favorite_devices() -> Vec<String> {
    settings().favorite_devices.get()
}

#[tauri::command]
pub fn set_favorite_devices(app: AppHandle, ids: Vec<String>) -> Result<Vec<String>> {
    let saved = settings().favorite_devices.update(|saved| *saved = ids)?;

    tray::refresh(&app);
    Ok(saved)
}

#[tauri::command]
pub async fn get_volume(direction: AudioDirection) -> Result<Volume> {
    AUDIO.run(move || audio::volume(direction)).await
}

#[tauri::command]
pub async fn set_volume(direction: AudioDirection, volume: f64) -> Result<()> {
    AUDIO
        .run(move || audio::set_volume(direction, volume))
        .await
}

#[tauri::command]
pub async fn set_mute(direction: AudioDirection, muted: bool) -> Result<()> {
    AUDIO.run(move || audio::set_mute(direction, muted)).await
}
