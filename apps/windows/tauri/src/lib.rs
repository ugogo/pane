mod accent_popup;
mod brightness_keys;
mod child_webview_url;
mod commands;
mod hardware;
mod platform;
mod power_notify;
mod services;
mod settings;
mod tray;

use commands::ambient::AmbientSync;
use commands::capture::{CaptureEditSessions, LatestCapture};
use commands::metrics::StartTime;
use hardware::LIGHTS;
use services::lights::{lights, log_failures};
use std::time::Instant;
use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

pub(crate) const APP_DISPLAY_NAME: &str = if cfg!(debug_assertions) {
    "Pane (dev)"
} else {
    "Pane"
};

pub fn run() {
    let boot = Instant::now();

    tauri::Builder::default()
        .manage(StartTime(boot))
        .manage(LatestCapture::default())
        .manage(CaptureEditSessions::default())
        .manage(AmbientSync::default())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION)
                .with_denylist(&[
                    "capture-preview",
                    "capture-zoom",
                    "area-selector",
                    "accent-popup",
                ])
                .build(),
        )
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Second launch: focus the existing window instead of opening a new one.
            tray::show_main_window(app);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(commands::hotkeys::on_shortcut)
                .build(),
        )
        .setup(|app| {
            settings::open(app.handle())?;

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(APP_DISPLAY_NAME);
                let _ = window.set_decorations(false);
                let _ = window.set_theme(Some(tauri::Theme::Dark));
            }
            tray::create(app)?;
            commands::hotkeys::restore_capture_hotkeys(app.handle());
            if let Err(e) = power_notify::register(app.handle().clone()) {
                eprintln!("Failed to register power notification: {e}");
            }
            brightness_keys::register(app.handle().clone());
            accent_popup::register(app.handle().clone());
            commands::audio::start_watch(app.handle().clone());
            let warm_windows_app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                if let Err(e) = commands::windows::prepare_capture_windows(warm_windows_app).await {
                    eprintln!("[startup] failed to warm capture windows: {e}");
                }
            });
            // Push persisted color/brightness back to each device so the
            // hardware matches what the UI displays. Cold-boot launches may
            // race USB enumeration, so give devices a moment to settle —
            // shorter than the wake-from-sleep delay since most launches
            // aren't at boot time.
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                let restored = LIGHTS.run(|| Ok(lights().restore_all())).await;
                log_failures("restoring", restored.unwrap_or_default());
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            // Close button hides the main window to tray rather than exiting.
            // Other windows (area-selector, capture-preview) close normally.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(commands::restrict_to_owner(tauri::generate_handler![
            commands::metrics::get_process_metrics,
            commands::startup::get_run_at_startup,
            commands::startup::set_run_at_startup,
            commands::system::sleep_computer,
            commands::capture::capture_fullscreen,
            commands::capture::capture_region,
            commands::capture::take_latest_capture,
            commands::capture::take_latest_capture_full,
            commands::capture::take_latest_capture_edit,
            commands::capture::commit_latest_capture_edit,
            commands::capture::copy_latest_capture_to_clipboard,
            commands::capture::save_latest_capture_to_desktop,
            commands::capture::save_edited_capture_to_desktop,
            commands::capture::replace_latest_capture_with_edit,
            commands::lights::list_lights,
            commands::lights::set_light,
            commands::lights::turn_off_light,
            commands::lights::get_light_presets,
            commands::lights::save_light_preset,
            commands::lights::delete_light_preset,
            commands::lights::apply_light_preset,
            commands::ambient::start_ambient_sync,
            commands::ambient::stop_ambient_sync,
            commands::ambient::set_ambient_brightness,
            commands::ambient::set_ambient_saturation,
            commands::ambient::set_ambient_warmth,
            commands::ambient::set_ambient_zones,
            commands::ambient::set_ambient_fps,
            commands::ambient::ambient_sync_status,
            commands::ambient::get_ambient_settings,
            commands::ambient::save_ambient_settings,
            commands::windows::prepare_capture_windows,
            commands::windows::show_area_selector,
            commands::windows::show_capture_preview,
            commands::windows::preview_ready,
            commands::windows::hide_capture_preview,
            commands::windows::show_capture_zoom,
            commands::windows::hide_capture_zoom,
            commands::windows::toggle_capture_zoom,
            commands::windows::show_image_editor,
            commands::windows::hide_image_editor,
            commands::windows::hide_area_selector,
            commands::windows::area_selector_origin,
            commands::windows::commit_region_capture,
            commands::windows::toggle_capture_preview,
            commands::hotkeys::get_capture_hotkeys,
            commands::hotkeys::set_capture_hotkey,
            commands::hotkeys::clear_capture_hotkey,
            commands::brightness::list_monitors,
            commands::brightness::refresh_monitors,
            commands::brightness::set_monitor_brightness,
            commands::brightness::set_monitor_contrast,
            commands::brightness::set_monitor_red_gain,
            commands::brightness::set_monitor_green_gain,
            commands::brightness::set_monitor_blue_gain,
            commands::brightness::adjust_all_brightness,
            commands::brightness::get_monitor_presets,
            commands::brightness::save_monitor_preset,
            commands::brightness::delete_monitor_preset,
            commands::brightness::apply_monitor_preset,
            commands::audio::list_output_devices,
            commands::audio::list_input_devices,
            commands::audio::set_default_output_device,
            commands::audio::set_default_input_device,
            commands::audio::get_output_volume,
            commands::audio::set_output_volume,
            commands::audio::set_output_mute,
            commands::audio::get_input_volume,
            commands::audio::set_input_volume,
            commands::audio::set_input_mute,
            commands::accent::accent_select,
            commands::accent::accent_dismiss,
            commands::accent::accent_popup_ready,
            commands::accent::get_accent_popup_enabled,
            commands::accent::set_accent_popup_enabled,
        ]))
        .run(tauri::generate_context!())
        .expect("error while running Pane");
}
