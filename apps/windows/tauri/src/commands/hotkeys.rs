use pane_core::hotkeys::CaptureAction;
use pane_core::Result;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{Shortcut, ShortcutEvent, ShortcutState};

use crate::commands::windows;
use crate::services::hotkeys;

/// Runs for every press of a shortcut, also while the main window is hidden.
pub fn on_shortcut(app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent) {
    if event.state() != ShortcutState::Pressed {
        return;
    }

    let Some(action) = hotkeys::action_for(shortcut) else {
        return;
    };

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let done = match action {
            CaptureAction::Fullscreen => windows::capture_fullscreen(app).await,
            CaptureAction::Area => windows::show_area_selector(app).await,
        };

        if let Err(e) = done {
            eprintln!("[hotkeys] capture failed: {e}");
        }
    });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyResult {
    pub action: CaptureAction,
    pub accelerator: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureHotkeys {
    pub fullscreen: String,
    pub area: String,
}

#[tauri::command]
pub fn get_capture_hotkeys() -> CaptureHotkeys {
    let saved = hotkeys::saved();
    let accelerator = |action| saved.get(action).unwrap_or_default().to_string();

    CaptureHotkeys {
        fullscreen: accelerator(CaptureAction::Fullscreen),
        area: accelerator(CaptureAction::Area),
    }
}

#[tauri::command]
pub fn set_capture_hotkey(
    app: AppHandle,
    action: CaptureAction,
    accelerator: String,
) -> Result<HotkeyResult> {
    let accelerator = accelerator.trim().to_string();
    let binding = Some(accelerator.clone()).filter(|a| !a.is_empty());
    hotkeys::change(&app, action, binding)?;

    Ok(HotkeyResult {
        action,
        accelerator,
    })
}

#[tauri::command]
pub fn clear_capture_hotkey(app: AppHandle, action: CaptureAction) -> Result<()> {
    hotkeys::change(&app, action, None)
}
