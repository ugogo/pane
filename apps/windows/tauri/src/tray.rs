//! The tray icon. Its menu holds what people change every day, so that they need no
//! window for it.

use std::sync::{MutexGuard, PoisonError};

use pane_core::audio::{favorites_first, AudioDevice, AudioDirection};
use pane_core::hotkeys::CaptureAction;
use pane_core::presets::Named;
use pane_core::problem;
use pane_core::tray::{label, TrayAction};
use pane_core::{Error, Result};
use tauri::async_runtime::{spawn, Mutex};
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Emitter, Listener, Manager, Wry};

use crate::hardware::{AUDIO, LIGHTS, MONITORS};
use crate::platform::audio;
use crate::services::lights::lights;
use crate::services::{capture_flow, lights as light_service, monitors, screen_sync, strip};
use crate::settings::settings;
use crate::APP_DISPLAY_NAME;

const ID: &str = "main";

pub fn create(app: &mut App) -> tauri::Result<()> {
    TrayIconBuilder::with_id(ID)
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip(APP_DISPLAY_NAME)
        .menu(&menu(app.handle(), &[], false)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            if let Some(action) = TrayAction::from_id(event.id.as_ref()) {
                start(app, action);
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    let handle = app.handle().clone();
    app.listen_any("audio-devices-changed", move |_| refresh(&handle));
    refresh(app.handle());

    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let was_hidden = !window.is_visible().unwrap_or(true);
        let _ = window.show();
        let _ = window.set_focus();

        if was_hidden {
            // What it shows can be hours old.
            let _ = app.emit_to("main", "window-reopened", ());

            for message in waiting_notices().drain(..) {
                let _ = app.emit_to("main", "tray-notice", message);
            }
        }
    }
}

/// Makes the menu again, in the background. Call it after a preset or a sound device
/// came, went or changed.
pub fn refresh(app: &AppHandle) {
    /// An older menu must not replace a newer one.
    static TURN: Mutex<()> = Mutex::const_new(());

    let app = app.clone();

    spawn(async move {
        let _turn = TURN.lock().await;

        let mut outputs = AUDIO
            .run(|| audio::devices(AudioDirection::Output))
            .await
            .unwrap_or_default();

        favorites_first(&mut outputs, &settings().favorite_devices.get());

        let has_strip = LIGHTS
            .run(|| Ok(strip::is_connected()))
            .await
            .unwrap_or_default();

        let replaced = menu(&app, &outputs, has_strip).and_then(|menu| match app.tray_by_id(ID) {
            Some(tray) => tray.set_menu(Some(menu)),
            None => Ok(()),
        });

        if let Err(e) = replaced {
            problem!("[tray] could not refresh the menu: {e}");
        }
    });
}

fn menu(app: &AppHandle, outputs: &[AudioDevice], has_strip: bool) -> tauri::Result<Menu<Wry>> {
    let line = || PredefinedMenuItem::separator(app);
    let menu = Menu::new(app)?;

    menu.append_items(&[
        &item(app, &format!("Show {APP_DISPLAY_NAME}"), TrayAction::Show)?,
        &line()?,
        &item(app, "Capture area", TrayAction::CaptureArea)?,
        &item(app, "Capture full screen", TrayAction::CaptureScreen)?,
        &line()?,
    ])?;

    let monitor_presets = settings().monitor_presets.get();
    let light_presets = settings().light_presets.get();

    append_presets(
        app,
        &menu,
        "Display preset",
        &monitor_presets,
        TrayAction::MonitorPreset,
    )?;
    append_presets(
        app,
        &menu,
        "Light preset",
        &light_presets,
        TrayAction::LightPreset,
    )?;
    menu.append(&item(app, "Turn lights off", TrayAction::LightsOff)?)?;

    let is_syncing = screen_sync::is_running();

    if has_strip || is_syncing {
        menu.append(&CheckMenuItem::with_id(
            app,
            TrayAction::ScreenSync.id(),
            "Screen sync",
            true,
            is_syncing,
            None::<&str>,
        )?)?;
    }

    if !outputs.is_empty() {
        let devices = Submenu::new(app, "Sound output", true)?;

        for device in outputs {
            devices.append(&CheckMenuItem::with_id(
                app,
                TrayAction::SoundOutput(device.id.clone()).id(),
                label(&device.name),
                true,
                device.is_default,
                None::<&str>,
            )?)?;
        }

        menu.append(&devices)?;
    }

    menu.append_items(&[&line()?, &item(app, "Quit", TrayAction::Quit)?])?;
    Ok(menu)
}

fn append_presets<T: Named>(
    app: &AppHandle,
    menu: &Menu<Wry>,
    title: &str,
    presets: &[T],
    action: fn(String) -> TrayAction,
) -> tauri::Result<()> {
    if presets.is_empty() {
        return Ok(());
    }

    let items = presets
        .iter()
        .map(|preset| item(app, preset.name(), action(preset.name().into())))
        .collect::<tauri::Result<Vec<_>>>()?;
    let items: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item as _).collect();

    menu.append(&Submenu::with_items(app, title, true, &items)?)
}

fn item(app: &AppHandle, text: &str, action: TrayAction) -> tauri::Result<MenuItem<Wry>> {
    MenuItem::with_id(app, action.id(), label(text), true, None::<&str>)
}

fn start(app: &AppHandle, action: TrayAction) {
    match action {
        TrayAction::Show => show_main_window(app),
        TrayAction::Quit => app.exit(0),
        action => {
            let app = app.clone();

            spawn(async move {
                if let Err(e) = perform(&app, action).await {
                    // Nothing else would say why nothing happened.
                    show_main_window(&app);
                    notify(&app, &e.message);
                }
            });
        }
    }
}

/// The main window hears of every change, to show the new values.
async fn perform(app: &AppHandle, action: TrayAction) -> Result<()> {
    match action {
        TrayAction::Show | TrayAction::Quit => Ok(()),

        TrayAction::CaptureArea => {
            capture_flow::run_shortcut(app, CaptureAction::Area).await;
            Ok(())
        }

        TrayAction::CaptureScreen => {
            // The menu would still be in the picture.
            tokio::time::sleep(capture_flow::FADE_OUT).await;
            capture_flow::run_shortcut(app, CaptureAction::Fullscreen).await;
            Ok(())
        }

        TrayAction::MonitorPreset(name) => {
            let preset = name.clone();
            let result = MONITORS
                .run(move || monitors::apply_preset(&preset))
                .await?;
            let _ = app.emit_to("main", "monitors-changed", &result.monitors);

            if !result.refused.is_empty() {
                let refused = result.refused.join(" and ");
                notify(app, &format!("Not all of \"{name}\" reached {refused}."));
            }

            Ok(())
        }

        TrayAction::LightPreset(name) => {
            let outcomes = LIGHTS
                .run(move || light_service::apply_preset(&name))
                .await?;

            for (id, outcome) in &outcomes {
                if let Ok(Some(warning)) = outcome.as_ref().map(|change| &change.warning) {
                    notify(app, &format!("{}: {warning}", lights().name(id)));
                }
            }

            report_lights(app, outcomes)
        }

        TrayAction::LightsOff => {
            let outcomes = LIGHTS.run(light_service::turn_all_off).await?;
            refresh(app);
            report_lights(app, outcomes)
        }

        TrayAction::ScreenSync => {
            let handle = app.clone();

            let switched = LIGHTS
                .run(move || match screen_sync::is_running() {
                    true => screen_sync::turn_off(),
                    false => screen_sync::turn_on(&handle, screen_sync::saved_settings()),
                })
                .await;

            // Also after an error: the click already changed the check mark.
            screen_sync::show_state(app);
            switched
        }

        // Windows reports the change, which refreshes this menu and the Sound page.
        TrayAction::SoundOutput(device) => AUDIO.run(move || audio::set_default(&device)).await,
    }
}

/// Fails when no light followed.
fn report_lights<T>(app: &AppHandle, outcomes: pane_core::lights::Outcomes<T>) -> Result<()> {
    let _ = app.emit_to("main", "lights-changed", ());

    let all = outcomes.len();
    let errors: Vec<String> = outcomes
        .into_iter()
        .filter_map(|(id, outcome)| {
            Some(format!(
                "{}: {}",
                lights().name(&id),
                outcome.err()?.message
            ))
        })
        .collect();

    if errors.is_empty() {
        return Ok(());
    }

    let message = errors.join(" ");

    if errors.len() == all {
        return Err(Error::failed(message));
    }

    notify(app, &message);
    Ok(())
}

/// For the next time the main window opens.
fn waiting_notices() -> MutexGuard<'static, Vec<String>> {
    static WAITING: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

    WAITING.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Shows in the main window, now or once it opens.
fn notify(app: &AppHandle, message: &str) {
    problem!("[tray] {message}");

    let is_open = app
        .get_webview_window("main")
        .is_some_and(|window| window.is_visible().unwrap_or(true));

    if is_open {
        let _ = app.emit_to("main", "tray-notice", message);
    } else {
        waiting_notices().push(message.into());
    }
}
