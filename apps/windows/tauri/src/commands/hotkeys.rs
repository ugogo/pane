use pane_core::hotkeys::CaptureAction;
use pane_core::Result;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{Shortcut, ShortcutEvent, ShortcutState};

use crate::services::{capture_flow, hotkeys};

/// Runs for every press of a shortcut, also while the main window is hidden.
pub fn on_shortcut(app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent) {
    if event.state() != ShortcutState::Pressed {
        return;
    }

    let Some(action) = hotkeys::action_for(shortcut) else {
        return;
    };

    let app = app.clone();
    tauri::async_runtime::spawn(async move { capture_flow::run_shortcut(&app, action).await });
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
    /// Those whose shortcut does nothing, because another app holds it.
    pub inactive: Vec<CaptureAction>,
}

#[tauri::command]
pub fn get_capture_hotkeys() -> CaptureHotkeys {
    let saved = hotkeys::saved();
    let accelerator = |action| saved.get(action).unwrap_or_default().to_string();

    CaptureHotkeys {
        fullscreen: accelerator(CaptureAction::Fullscreen),
        area: accelerator(CaptureAction::Area),
        inactive: hotkeys::inactive(),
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
