use pane_core::audio::{AudioDevice, AudioDirection, Volume};
use pane_core::Result;

use crate::hardware::AUDIO;
use crate::platform::audio;

#[tauri::command]
pub async fn list_audio_devices(direction: AudioDirection) -> Result<Vec<AudioDevice>> {
    AUDIO.run(move || audio::devices(direction)).await
}

/// Whether the device plays or records is part of its id.
#[tauri::command]
pub async fn set_default_audio_device(device_id: String) -> Result<()> {
    AUDIO.run(move || audio::set_default(&device_id)).await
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
