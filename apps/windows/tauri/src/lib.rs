mod brightness_keys;
mod capture_images;
mod commands;
mod hardware;
mod platform;
mod popups;
mod power_notify;
mod services;
mod settings;
mod tray;

use commands::metrics::StartTime;
use pane_core::problem;
use popups::Popup;
use services::capture_flow;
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
        .manage(StartTime::new(boot))
        .register_asynchronous_uri_scheme_protocol(capture_images::SCHEME, capture_images::respond)
        .plugin(tauri_plugin_dialog::init())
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
            if let Err(e) = commands::startup::update_entry() {
                problem!("Failed to update the startup entry: {e}");
            }
            services::hotkeys::restore(app.handle());
            if let Err(e) = power_notify::register(app.handle().clone()) {
                problem!("Failed to register power notification: {e}");
            }
            brightness_keys::register(app.handle().clone());
            services::accents::register(app.handle().clone());
            platform::audio::start_watch(app.handle().clone());
            // Push persisted color/brightness back to each device so the
            // hardware matches what the UI displays. Cold-boot launches may
            // race USB enumeration, so give devices a moment to settle —
            // shorter than the wake-from-sleep delay since most launches
            // aren't at boot time.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                services::restore::restore(handle).await;
            });
            // A monitor often misses its first reads, so that the Display page and
            // the brightness keys would have to wait for it.
            tauri::async_runtime::spawn(hardware::MONITORS.run(|| {
                services::monitors::monitors().scan();
                Ok(())
            }));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Focused(false) = event {
                if window.label() == Popup::CaptureZoom.label() {
                    capture_flow::zoom_lost_focus(window.app_handle());
                }
            }

            // Close button hides the main window to tray rather than exiting.
            // The editor asks about unsaved changes. Other windows close normally.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                } else if window.label() == Popup::ImageEditor.label() {
                    api.prevent_close();
                    capture_flow::ask_to_close_editor(window.app_handle());
                }
            }
        })
        .invoke_handler(commands::restrict_to_owner(tauri::generate_handler![
            commands::metrics::get_process_metrics,
            commands::metrics::get_recent_problems,
            commands::startup::get_run_at_startup,
            commands::startup::set_run_at_startup,
            commands::startup::main_window_ready,
            commands::system::sleep_computer,
            commands::capture::take_latest_capture,
            commands::capture::take_latest_capture_full,
            commands::capture::take_latest_capture_edit,
            commands::capture::commit_latest_capture_edit,
            commands::capture::copy_capture_to_clipboard,
            commands::capture::save_capture,
            commands::capture::show_saved_capture,
            commands::capture::get_capture_options,
            commands::capture::set_capture_options,
            commands::capture::get_editor_settings,
            commands::capture::save_editor_settings,
            commands::capture::get_capture_folder,
            commands::capture::choose_capture_folder,
            commands::capture::save_captures_to_desktop,
            commands::capture::replace_latest_capture_with_edit,
            commands::capture::finish_edit,
            commands::lights::list_lights,
            commands::lights::set_light,
            commands::lights::turn_off_light,
            commands::lights::get_light_presets,
            commands::lights::save_light_preset,
            commands::lights::delete_light_preset,
            commands::lights::restore_light_preset,
            commands::lights::apply_light_preset,
            commands::ambient::start_ambient_sync,
            commands::ambient::stop_ambient_sync,
            commands::ambient::retune_ambient_sync,
            commands::ambient::ambient_sync_status,
            commands::ambient::get_ambient_settings,
            commands::ambient::save_ambient_settings,
            commands::windows::prepare_popups,
            commands::windows::capture_fullscreen,
            commands::windows::show_area_selector,
            commands::windows::preview_ready,
            commands::windows::hide_capture_preview,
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
            commands::monitors::list_monitors,
            commands::monitors::set_monitor,
            commands::monitors::get_monitor_presets,
            commands::monitors::save_monitor_preset,
            commands::monitors::delete_monitor_preset,
            commands::monitors::restore_monitor_preset,
            commands::monitors::apply_monitor_preset,
            commands::audio::list_audio_devices,
            commands::audio::set_default_audio_device,
            commands::audio::get_favorite_devices,
            commands::audio::set_favorite_devices,
            commands::audio::get_volume,
            commands::audio::set_volume,
            commands::audio::set_mute,
            commands::accent::accent_select,
            commands::accent::accent_popup_ready,
            commands::accent::get_accent_popup_enabled,
            commands::accent::set_accent_popup_enabled,
        ]))
        .build(tauri::generate_context!())
        .expect("error while starting Pane")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                services::screen_sync::close();
            }
        });
}
