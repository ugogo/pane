//! Accents for a held letter, in every app. A keyboard hook reports each key to
//! [`LongPress`], which decides; this carries out what it says.

use pane_core::problem;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};
use std::thread::{self, Thread};
use std::time::Instant;

use pane_core::accents::{Effect, Key, LongPress, Modifiers};
use pane_core::Result;
use tauri::{AppHandle, WebviewWindow};
use windows::Win32::Foundation::{HINSTANCE, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    VIRTUAL_KEY, VK_ESCAPE, VK_LEFT, VK_RETURN, VK_RIGHT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, GetWindowLongPtrW, SetWindowLongPtrW,
    SetWindowsHookExW, GWL_EXSTYLE, KBDLLHOOKSTRUCT, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP,
    WM_SYSKEYDOWN, WM_SYSKEYUP, WS_EX_NOACTIVATE,
};

use crate::platform::typing;
use crate::popups::{self, Popup};
use crate::settings::settings;

static APP: OnceLock<AppHandle> = OnceLock::new();
static ENABLED: AtomicBool = AtomicBool::new(true);

/// The page has loaded and can be told what to show.
static PAGE_READY: AtomicBool = AtomicBool::new(false);

/// Sleeps while no letter is held; the hook wakes it.
static TIMER: OnceLock<Thread> = OnceLock::new();

fn long_press() -> MutexGuard<'static, LongPress> {
    static LONG_PRESS: Mutex<LongPress> = Mutex::new(LongPress::new());

    LONG_PRESS.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn register(app: AppHandle) {
    if APP.set(app).is_err() {
        return;
    }

    ENABLED.store(settings().accents.get().enabled, Ordering::Relaxed);

    thread::spawn(|| {
        if let Err(e) = run_hook() {
            problem!("[accents] keyboard hook failed: {e}");
        }
    });
    thread::spawn(run_timer);
}

/// Loads the popup in the background, so that it is ready for the first letter.
pub fn prepare(app: &AppHandle) {
    if is_enabled() && popups::find(app, Popup::Accents).is_none() {
        if let Err(e) = popups::open(app, Popup::Accents) {
            problem!("[accents] could not prepare the popup: {e}");
        }
    }
}

pub fn is_enabled() -> bool {
    ENABLED.load(Ordering::Relaxed)
}

pub fn page_ready() {
    PAGE_READY.store(true, Ordering::Release);
}

/// Saves the choice too. An open popup closes at once.
pub fn set_enabled(app: &AppHandle, enabled: bool) {
    ENABLED.store(enabled, Ordering::Relaxed);
    settings()
        .accents
        .update_even_if_unsaved(|saved| saved.enabled = enabled);

    if enabled {
        let app = app.clone();
        tauri::async_runtime::spawn(async move { prepare(&app) });
    } else {
        // The hook no longer reports when a key goes up.
        *long_press() = LongPress::new();
        hide_popup();
    }
}

/// The user clicked an accent.
pub fn pick(accent: char) {
    // A second click must not replace another letter.
    let was_open = long_press().close();

    if was_open {
        carry_out(Effect::Replace(accent));
    }
}

fn carry_out(effect: Effect) {
    match effect {
        Effect::Highlight(index) => highlight(index),
        Effect::Close => hide_popup(),
        Effect::Replace(accent) => {
            hide_popup();
            typing::replace_letter(accent);
        }
    }
}

fn run_timer() {
    let _ = TIMER.set(thread::current());

    loop {
        let wait = long_press().opens_in(Instant::now());

        // A wake-up that comes before this returns at once: no key is missed.
        match wait {
            Some(wait) => thread::park_timeout(wait),
            None => thread::park(),
        }

        let accents = {
            let mut long_press = long_press();

            // Windows does not report every release, for example when an app that
            // runs as administrator takes the focus.
            if let Some(letter) = long_press.held().filter(|l| !typing::is_letter_down(*l)) {
                long_press.release(Key::Letter(letter));
            }

            long_press.open(Instant::now())
        };

        if let (Some(accents), Some(app)) = (accents, APP.get()) {
            let caret = typing::caret_position();

            // Building a window needs the main thread to be free.
            tauri::async_runtime::spawn(async move {
                if let Err(e) = show_popup(app, accents, (caret.x, caret.y)) {
                    problem!("[accents] could not show the popup: {e}");
                    long_press().close();
                    hide_popup();
                }
            });
        }
    }
}

fn open_popup(app: &AppHandle, accents: &[char], caret: (i32, i32)) -> Result<WebviewWindow> {
    let window = popups::open_accents(app, accents, caret)?;

    // The user goes on typing in their own app, which gets the accent too.
    set_no_activate(&window);

    Ok(window)
}

fn show_popup(app: &AppHandle, accents: &[char], caret: (i32, i32)) -> Result<()> {
    if long_press().selected().is_none() {
        return Ok(());
    }

    let prepared = popups::find(app, Popup::Accents).is_some();
    let window = open_popup(app, accents, caret)?;

    // The page is still loading, and cannot be told about the accents yet.
    if prepared && !PAGE_READY.load(Ordering::Acquire) {
        let _ = window.navigate(popups::url(app, Popup::Accents, accents)?);
    }

    if let Ok(accents) = serde_json::to_string(accents) {
        let _ = window.eval(format!(
            "window.__accentShow&&window.__accentShow({accents})"
        ));
    }

    // Without the focus: the hook gets the keys, not the page.
    let _ = window.show();

    // Keys that came while the window opened.
    match long_press().selected() {
        Some(0) => {}
        Some(index) => highlight(index),
        None => hide_popup(),
    }

    Ok(())
}

/// The popup never has the focus, and Windows delays events to such a window. A
/// script runs at once.
fn highlight(index: usize) {
    if let Some(window) = APP.get().and_then(|app| popups::find(app, Popup::Accents)) {
        let _ = window.eval(format!("window.__accentSel&&window.__accentSel({index})"));
    }
}

fn hide_popup() {
    if let Some(app) = APP.get() {
        let _ = popups::hide(app, Popup::Accents);
    }
}

/// Adds `WS_EX_NOACTIVATE` to the popup so showing it does not pull
/// foreground focus away from the app the user is typing in. The HWND is
/// taken from Tauri (whose `windows` crate version may differ from ours), so
/// we round-trip through the raw pointer value to stay version-agnostic.
fn set_no_activate(window: &WebviewWindow) {
    let Ok(h) = window.hwnd() else { return };
    let hwnd = HWND(h.0 as *mut _);
    unsafe {
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_NOACTIVATE.0 as isize);
    }
}

fn run_hook() -> windows::core::Result<()> {
    // SAFETY: the hook lives as long as this thread, which never leaves the loop.
    unsafe {
        let module: HINSTANCE = GetModuleHandleW(None)?.into();
        SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_key), Some(module), 0)?;

        // Windows calls the hook from here.
        let mut message = MSG::default();
        while GetMessageW(&mut message, None, 0, 0).as_bool() {
            DispatchMessageW(&message);
        }
    }

    Ok(())
}

/// Windows waits for this before it types anything, so it has to be quick.
unsafe extern "system" fn on_key(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let next = || CallNextHookEx(None, code, wparam, lparam);

    if code < 0 || !is_enabled() {
        return next();
    }

    let event = &*(lparam.0 as *const KBDLLHOOKSTRUCT);

    if event.dwExtraInfo == typing::TYPED_BY_PANE {
        return next();
    }

    let key = key_of(event.vkCode);

    let is_press = match wparam.0 as u32 {
        WM_KEYDOWN | WM_SYSKEYDOWN => true,
        WM_KEYUP | WM_SYSKEYUP => false,
        _ => return next(),
    };

    if !is_press {
        long_press().release(key);
        return next();
    }

    let modifiers = Modifiers {
        upper_case: typing::is_upper_case(),
        command: typing::is_command(),
    };

    let (answer, is_held) = {
        let mut long_press = long_press();
        let now = Instant::now();
        let answer = long_press.press(key, modifiers, now, typing::is_text_field);
        (answer, long_press.opens_in(now).is_some())
    };

    if let Some(timer) = TIMER.get().filter(|_| is_held) {
        timer.unpark();
    }

    if let Some(effect) = answer.effect {
        carry_out(effect);
    }

    if answer.pass {
        next()
    } else {
        LRESULT(1)
    }
}

fn key_of(code: u32) -> Key {
    match (code, u16::try_from(code).map(VIRTUAL_KEY)) {
        // The codes of letters and digits are those of ASCII.
        (0x30..=0x39, _) => Key::Digit((code - 0x30) as u8),
        (0x41..=0x5A, _) => Key::Letter(code as u8 as char),
        (_, Ok(VK_RETURN)) => Key::Enter,
        (_, Ok(VK_ESCAPE)) => Key::Escape,
        (_, Ok(VK_LEFT)) => Key::Left,
        (_, Ok(VK_RIGHT)) => Key::Right,
        _ => Key::Other(code),
    }
}
