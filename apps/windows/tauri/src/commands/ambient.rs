use pane_core::screen_sync::AmbientSettings;
use pane_core::Result;
use tauri::AppHandle;

use crate::hardware::LIGHTS;
use crate::services::screen_sync;
use crate::tray;

/// Make the DX Light strip follow the colors of the main screen.
#[tauri::command]
pub async fn start_ambient_sync(app: AppHandle, settings: AmbientSettings) -> Result<()> {
    let handle = app.clone();

    let started = LIGHTS
        .run(move || screen_sync::turn_on(&handle, settings))
        .await;

    tray::refresh(&app);
    started
}

#[tauri::command]
pub async fn stop_ambient_sync(app: AppHandle) -> Result<()> {
    let stopped = LIGHTS.run(screen_sync::turn_off).await;
    tray::refresh(&app);
    stopped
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
