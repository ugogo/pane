use pane_core::{Error, ErrorCode};
use tauri::ipc::Invoke;
use tauri::Wry;

pub mod accent;
pub mod ambient;
pub mod audio;
pub mod brightness;
pub mod capture;
pub mod capture_sound;
pub mod desktop_duplication;
pub mod dx_light;
pub mod dynamic_lighting;
pub mod hotkeys;
pub mod light_presets;
pub mod light_state;
pub mod lighting;
pub mod metrics;
pub mod startup;
pub mod system;
pub mod windows;

/// The only window that may call `command`. A command that is not listed here
/// belongs to the main window, so popups get no access by default.
fn owner(command: &str) -> &'static str {
    match command {
        "accent_dismiss" | "accent_popup_ready" | "accent_select" => "accent-popup",

        "area_selector_origin" | "commit_region_capture" | "hide_area_selector" => "area-selector",

        "copy_latest_capture_to_clipboard"
        | "hide_capture_preview"
        | "preview_ready"
        | "save_latest_capture_to_desktop"
        | "show_image_editor"
        | "take_latest_capture"
        | "toggle_capture_zoom" => "capture-preview",

        "hide_capture_zoom" | "take_latest_capture_full" => "capture-zoom",

        "commit_latest_capture_edit"
        | "hide_image_editor"
        | "replace_latest_capture_with_edit"
        | "save_edited_capture_to_desktop"
        | "take_latest_capture_edit" => "image-editor",

        _ => "main",
    }
}

/// Reject IPC calls from a window that does not own the command.
///
/// App-defined commands are not gated by Tauri's capability system — only
/// core/plugin permissions are — so a compromised popup webview could
/// otherwise invoke any registered command.
pub fn restrict_to_owner(
    handler: impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static {
    move |invoke| {
        let command = invoke.message.command();
        let window = invoke.message.webview_ref().label();

        if window == owner(command) {
            return handler(invoke);
        }

        let error = format!("Command '{command}' is not permitted from window '{window}'.");
        invoke
            .resolver
            .reject(Error::new(ErrorCode::NotAllowed, error));
        true
    }
}

#[cfg(test)]
mod tests {
    use super::owner;

    #[test]
    fn popups_only_own_their_commands() {
        assert_eq!(owner("accent_select"), "accent-popup");
        assert_eq!(owner("commit_region_capture"), "area-selector");
        assert_eq!(owner("capture_fullscreen"), "main");
        assert_eq!(owner("a_command_added_later"), "main");
    }

    /// A renamed command would silently fall back to the main window and break
    /// its popup.
    #[test]
    fn listed_commands_are_registered() {
        let registered = include_str!("../lib.rs");
        let source = include_str!("mod.rs");
        let (_, table) = source.split_once("match command {").unwrap();
        let (table, _) = table.split_once("_ => \"main\"").unwrap();

        let commands = table
            .split('"')
            .skip(1)
            .step_by(2)
            .filter(|name| !name.contains('-'));

        for command in commands {
            assert!(
                registered.contains(&format!("::{command},")),
                "{command} is not registered"
            );
        }
    }
}
