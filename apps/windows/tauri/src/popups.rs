//! Pane's secondary windows. They are built once, hidden, and then shown and
//! hidden again, because a new webview takes long to load.

use std::sync::Mutex;

use pane_core::placement::{Display, PhysicalPlacement, Placement, Screen};
use pane_core::{Error, Result};
use tauri::webview::Color;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Monitor, PhysicalPosition,
    PhysicalSize, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_TRANSITIONS_FORCEDISABLED};
use windows_core::BOOL;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Popup {
    Accents,
    AreaSelector,
    CapturePreview,
    CaptureZoom,
    ImageEditor,
}

impl Popup {
    /// The name of the window, also in `capabilities/` and `commands/mod.rs`.
    pub fn label(self) -> &'static str {
        match self {
            Popup::Accents => "accent-popup",
            Popup::AreaSelector => "area-selector",
            Popup::CapturePreview => "capture-preview",
            Popup::CaptureZoom => "capture-zoom",
            Popup::ImageEditor => "image-editor",
        }
    }

    /// The file in the `routes` folder of the frontend.
    fn route(self) -> &'static str {
        match self {
            Popup::CapturePreview => "preview",
            popup => popup.label(),
        }
    }

    fn title(self) -> &'static str {
        match self {
            Popup::Accents => "Accent Popup",
            Popup::AreaSelector => "Select region",
            Popup::CapturePreview => "Capture",
            Popup::CaptureZoom => "Capture preview",
            Popup::ImageEditor => "Edit capture",
        }
    }
}

pub fn find(app: &AppHandle, popup: Popup) -> Option<WebviewWindow> {
    app.get_webview_window(popup.label())
}

/// The window, still hidden if it was, at its place. Not for the main thread, which
/// has to be free to build it.
pub fn open(app: &AppHandle, popup: Popup) -> Result<WebviewWindow> {
    let (_, screen) = main_screen(app)?;

    let placement = match popup {
        Popup::Accents => screen.accents((0.0, 0.0), 0),
        Popup::AreaSelector => screen.area_selector(),
        Popup::CapturePreview => screen.capture_preview(),
        Popup::CaptureZoom => screen.capture_zoom(None),
        Popup::ImageEditor => screen.image_editor(),
    };

    open_with(app, popup, placement, &[])
}

/// The size is that of the capture, which gives the window its shape.
pub fn open_zoom(app: &AppHandle, size: (u32, u32)) -> Result<WebviewWindow> {
    let (_, screen) = main_screen(app)?;

    open_with(
        app,
        Popup::CaptureZoom,
        screen.capture_zoom(Some(size)),
        &[],
    )
}

/// Opens on the monitor of the caret, which is in physical pixels. The accents go
/// into the address of the page, because events only arrive once it has loaded.
pub fn open_accents(app: &AppHandle, accents: &[char], caret: (i32, i32)) -> Result<WebviewWindow> {
    let (_, main) = main_screen(app)?;
    let display = display_at(app, caret)?;

    let window = open_with(
        app,
        Popup::Accents,
        main.accents((0.0, 0.0), accents.len()),
        accents,
    )?;

    place_physical(&window, display.accents(caret, accents.len()))?;
    Ok(window)
}

fn open_with(
    app: &AppHandle,
    popup: Popup,
    placement: Placement,
    accents: &[char],
) -> Result<WebviewWindow> {
    // Two threads must not both find that there is no window yet.
    static OPENING: Mutex<()> = Mutex::new(());
    let _turn = OPENING.lock().unwrap();

    let Some(window) = find(app, popup) else {
        return build(app, popup, placement, accents);
    };

    // The editor stays where the user moved it, and the accents go to the caret.
    if !matches!(popup, Popup::ImageEditor | Popup::Accents) {
        place(&window, placement)?;
    }

    Ok(window)
}

fn build(
    app: &AppHandle,
    popup: Popup,
    placement: Placement,
    accents: &[char],
) -> Result<WebviewWindow> {
    let url = WebviewUrl::External(url(app, popup, accents)?);

    let window = WebviewWindowBuilder::new(app, popup.label(), url)
        .title(popup.title())
        .inner_size(placement.width, placement.height)
        .position(placement.x, placement.y)
        .decorations(false)
        .shadow(popup != Popup::CapturePreview)
        .skip_taskbar(!matches!(popup, Popup::CapturePreview | Popup::ImageEditor))
        .resizable(!matches!(popup, Popup::Accents | Popup::AreaSelector))
        .focused(false)
        .visible(false)
        // A capture must not show the preview of the one before it.
        .content_protected(matches!(
            popup,
            Popup::AreaSelector | Popup::CapturePreview | Popup::CaptureZoom
        ));

    let window = if popup == Popup::ImageEditor {
        window.min_inner_size(560.0, 420.0)
    } else {
        window
            .transparent(true)
            .background_color(Color(0, 0, 0, 0))
            .always_on_top(true)
    };

    let window = window.build().map_err(Error::failed)?;

    // Windows would fade the window in and out, over its own animation.
    disable_transitions(&window);

    Ok(window)
}

fn place(window: &WebviewWindow, placement: Placement) -> Result<()> {
    let Placement {
        x,
        y,
        width,
        height,
    } = placement;

    window
        .set_size(LogicalSize::new(width, height))
        .and_then(|()| window.set_position(LogicalPosition::new(x, y)))
        .map_err(Error::failed)
}

/// For any monitor. Windows changes the size when a window gets to a monitor with
/// another scale, and can shift it, so the size comes second and the place again.
fn place_physical(window: &WebviewWindow, placement: PhysicalPlacement) -> Result<()> {
    let PhysicalPlacement {
        x,
        y,
        width,
        height,
    } = placement;
    let position = PhysicalPosition::new(x, y);

    window
        .set_position(position)
        .and_then(|()| window.set_size(PhysicalSize::new(width, height)))
        .and_then(|()| window.set_position(position))
        .map_err(Error::failed)
}

/// The address of a page of the frontend: next to the one in the main window,
/// which is a development server or the files inside the app.
pub fn url(app: &AppHandle, popup: Popup, accents: &[char]) -> Result<Url> {
    let main = app
        .get_webview_window("main")
        .ok_or("The main window is missing.")?;
    let mut url = main.url().map_err(Error::failed)?;

    // A popup built on `about:blank` would stay empty until Pane restarts.
    if url.cannot_be_a_base() {
        return Err("The main window is still loading.".into());
    }

    url.set_path(popup.route());
    url.set_query(None);

    if !accents.is_empty() {
        let accents: Vec<String> = accents.iter().map(char::to_string).collect();
        url.query_pairs_mut()
            .append_pair("chars", &accents.join(","));
    }

    Ok(url)
}

/// Shows a popup and gives it the focus.
pub fn show(window: &WebviewWindow) -> Result<()> {
    window.show().map_err(Error::failed)?;
    let _ = window.set_focus();
    Ok(())
}

pub fn hide(app: &AppHandle, popup: Popup) -> Result<()> {
    find(app, popup).map_or(Ok(()), |window| window.hide().map_err(Error::failed))
}

pub fn is_visible(app: &AppHandle, popup: Popup) -> bool {
    find(app, popup).is_some_and(|window| window.is_visible().unwrap_or(false))
}

/// Tells the page of a popup that it has something new to show.
pub fn refresh(app: &AppHandle, popup: Popup) -> Result<()> {
    app.emit_to(popup.label(), "refresh-capture", ())
        .map_err(Error::failed)
}

/// The scale of the main screen, and its size in logical pixels.
fn main_screen(app: &AppHandle) -> Result<(f64, Screen)> {
    let monitor = app
        .primary_monitor()
        .map_err(Error::failed)?
        .ok_or("There is no main screen.")?;

    Ok((monitor.scale_factor(), screen_of(&monitor)))
}

/// The monitor that shows this point, or else the main one.
fn display_at(app: &AppHandle, (x, y): (i32, i32)) -> Result<Display> {
    let monitor = app
        .monitor_from_point(f64::from(x), f64::from(y))
        .map_err(Error::failed)?;

    let monitor = match monitor {
        Some(monitor) => monitor,
        None => app
            .primary_monitor()
            .map_err(Error::failed)?
            .ok_or("There is no main screen.")?,
    };

    Ok(Display {
        origin: (*monitor.position()).into(),
        scale: monitor.scale_factor(),
        screen: screen_of(&monitor),
    })
}

fn screen_of(monitor: &Monitor) -> Screen {
    let scale = monitor.scale_factor();
    let size = monitor.size().to_logical(scale);
    let work = monitor.work_area();
    let work_top = f64::from(work.position.y - monitor.position().y);

    Screen {
        width: size.width,
        height: size.height,
        work_bottom: (work_top + f64::from(work.size.height)) / scale,
    }
}

fn disable_transitions(window: &WebviewWindow) {
    // Tauri may use another version of the `windows` crate, so take the pointer.
    let Ok(handle) = window.hwnd() else { return };
    let disabled = BOOL(1);

    // SAFETY: the window exists, and the size is that of the value.
    unsafe {
        let _ = DwmSetWindowAttribute(
            HWND(handle.0 as *mut _),
            DWMWA_TRANSITIONS_FORCEDISABLED,
            &disabled as *const _ as *const _,
            std::mem::size_of::<BOOL>() as u32,
        );
    }
}
