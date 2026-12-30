use pane_core::screen_sync::AmbientSettings;
use pane_core::Result;

use crate::hardware::LIGHTS;
use crate::services::screen_sync;

/// Make the DX Light strip follow the colors of the main screen.
#[tauri::command]
pub async fn start_ambient_sync(settings: AmbientSettings) -> Result<()> {
    LIGHTS.run(move || screen_sync::turn_on(settings)).await
}

#[tauri::command]
pub async fn stop_ambient_sync() -> Result<()> {
    LIGHTS.run(screen_sync::turn_off).await
}

/// Change a running loop without restarting it. Does nothing when none runs.
///
/// It only stores values, so it is not `async`: a fast drag stays in order.
#[tauri::command]
pub fn retune_ambient_sync(settings: AmbientSettings) {
    screen_sync::retune(settings);
}

/// Not on the main thread: it can wait for a write to the strip.
#[tauri::command]
pub async fn ambient_sync_status() -> bool {
    screen_sync::is_running()
}

/// The persisted screen-sync settings, used to seed the UI sliders on load.
#[tauri::command]
pub fn get_ambient_settings() -> AmbientSettings {
    screen_sync::saved_settings()
}

/// Save the settings for the next start. Does not change a running loop.
#[tauri::command]
pub async fn save_ambient_settings(settings: AmbientSettings) -> Result<()> {
    LIGHTS
        .run(move || {
            screen_sync::save_settings(settings);
            Ok(())
        })
        .await
}
