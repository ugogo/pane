use pane_core::Result;

use crate::services::accents;

#[tauri::command]
pub fn accent_select(ch: String) -> Result<()> {
    accents::pick(ch.chars().next().ok_or("empty character")?);
    Ok(())
}

#[tauri::command]
pub fn accent_popup_ready() -> Result<()> {
    accents::page_ready();
    Ok(())
}

#[tauri::command]
pub fn get_accent_popup_enabled() -> bool {
    accents::is_enabled()
}

#[tauri::command]
pub fn set_accent_popup_enabled(app: tauri::AppHandle, enabled: bool) -> Result<()> {
    accents::set_enabled(&app, enabled);
    Ok(())
}
