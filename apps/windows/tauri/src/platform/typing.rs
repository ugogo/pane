//! What the user types into, and typing in their place.

use pane_core::placement::assumed_caret;
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
    KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_BACK, VK_CAPITAL,
    VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetCursorPos, GetForegroundWindow, GetGUIThreadInfo, GetParent, GetWindowRect,
    GetWindowThreadProcessId, GUITHREADINFO,
};

/// Marks what Pane types, so that its own keyboard hook lets it through.
pub const TYPED_BY_PANE: usize = 0x504E_4143; // "PNAC"

/// Whether Shift or Caps Lock makes letters upper case, but not both.
pub fn is_upper_case() -> bool {
    // SAFETY: both only read the state of a key.
    let (shift, caps) = unsafe {
        (
            GetKeyState(VK_SHIFT.0.into()) < 0,
            GetKeyState(VK_CAPITAL.0.into()) & 1 != 0,
        )
    };

    shift != caps
}

/// Whether Ctrl, Alt or a Windows key is down.
pub fn is_command() -> bool {
    [VK_CONTROL, VK_MENU, VK_LWIN, VK_RWIN]
        .into_iter()
        // SAFETY: this only reads the state of a key.
        .any(|key| unsafe { GetAsyncKeyState(key.0.into()) } < 0)
}

/// Whether this letter, in upper case, is down.
pub fn is_letter_down(letter: char) -> bool {
    // SAFETY: this only reads the state of a key, whose code is that of ASCII.
    unsafe { GetAsyncKeyState(letter as i32) < 0 }
}

/// Deletes the last letter and types this one.
pub fn replace_letter(ch: char) {
    send_backspace();
    inject_unicode(ch);
}

/// Injects a unicode character into whichever window currently has focus.
fn inject_unicode(ch: char) {
    let code = ch as u32;
    if code > 0xFFFF {
        // Supplementary plane: emit a surrogate pair.
        let c = code - 0x10000;
        let high = (0xD800 + (c >> 10)) as u16;
        let low = (0xDC00 + (c & 0x3FF)) as u16;
        do_send_unicode_pair(high, low);
    } else {
        do_send_unicode(code as u16);
    }
}

fn do_send_unicode(code: u16) {
    let inputs = [unicode_input(code, false), unicode_input(code, true)];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn do_send_unicode_pair(high: u16, low: u16) {
    let inputs = [
        unicode_input(high, false),
        unicode_input(high, true),
        unicode_input(low, false),
        unicode_input(low, true),
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn unicode_input(wchar: u16, keyup: bool) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(0),
                wScan: wchar,
                dwFlags: if keyup {
                    KEYEVENTF_UNICODE | KEYEVENTF_KEYUP
                } else {
                    KEYEVENTF_UNICODE
                },
                time: 0,
                dwExtraInfo: TYPED_BY_PANE,
            },
        },
    }
}

/// Sends a single Backspace to delete the base letter that was typed when
/// the accent key was first pressed, so the chosen variant replaces it.
fn send_backspace() {
    let inputs = [vk_input(VK_BACK.0, false), vk_input(VK_BACK.0, true)];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn vk_input(vk: u16, keyup: bool) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: if keyup {
                    KEYEVENTF_KEYUP
                } else {
                    KEYBD_EVENT_FLAGS(0)
                },
                time: 0,
                dwExtraInfo: TYPED_BY_PANE,
            },
        },
    }
}

/// In physical pixels. A guess when the app does not tell.
pub fn caret_position() -> POINT {
    unsafe {
        let hwnd = GetForegroundWindow();
        if !hwnd.is_invalid() {
            let thread_id = GetWindowThreadProcessId(hwnd, None);
            let mut gti = GUITHREADINFO {
                cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
                ..Default::default()
            };
            if GetGUIThreadInfo(thread_id, &mut gti).is_ok() && !gti.hwndCaret.is_invalid() {
                let mut pt = POINT {
                    x: gti.rcCaret.left,
                    y: gti.rcCaret.top,
                };
                let _ = ClientToScreen(gti.hwndCaret, &mut pt);
                return pt;
            }

            let mut window = RECT::default();
            if GetWindowRect(hwnd, &mut window).is_ok() {
                let RECT {
                    left,
                    top,
                    right,
                    bottom,
                } = window;
                let (x, y) = assumed_caret(left, top, right, bottom);
                return POINT { x, y };
            }
        }
        let mut cursor = POINT::default();
        let _ = GetCursorPos(&mut cursor);
        cursor
    }
}

// Window classes whose focus reliably means "the user can type text", even
// though they expose no classic Win32 caret. Chromium/Electron (Claude, VS
// Code, Discord, browsers), WebView2 hosts (WhatsApp, Teams), and
// console/terminal hosts (PowerShell, cmd, Windows Terminal) all fall here.
const TEXT_WINDOW_CLASSES: &[&str] = &[
    "Chrome_RenderWidgetHostHWND",   // Chromium/Electron content surface
    "Chrome_WidgetWin_0",            // WebView2 content host (WhatsApp, etc.)
    "Chrome_WidgetWin_1",            // Chromium/Electron top-level window
    "ConsoleWindowClass",            // classic conhost (PowerShell, cmd)
    "CASCADIA_HOSTING_WINDOW_CLASS", // Windows Terminal
    "Windows.UI.Core.CoreWindow",    // UWP apps
];

fn class_name_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 256];
    let len = unsafe { GetClassNameW(hwnd, &mut buf) };
    if len <= 0 {
        return String::new();
    }
    String::from_utf16_lossy(&buf[..len as usize])
}

fn class_is_text_capable(hwnd: HWND) -> bool {
    if hwnd.is_invalid() {
        return false;
    }
    let class = class_name_of(hwnd);
    TEXT_WINDOW_CLASSES.iter().any(|c| *c == class)
}

/// True when `hwnd` or any parent up the z-order parent chain is text-capable.
/// WebView2 and Electron often put keyboard focus on a nested child whose class
/// is not itself on the allowlist.
fn hwnd_or_ancestor_is_text_capable(mut hwnd: HWND) -> bool {
    while !hwnd.is_invalid() {
        if class_is_text_capable(hwnd) {
            return true;
        }
        hwnd = unsafe { GetParent(hwnd).unwrap_or_default() };
    }
    false
}

/// Whether the user is typing text now. A live Win32 caret is the
/// strongest signal (native edit controls); failing that we fall back to the
/// focused/foreground window class so apps that render their own caret
/// (Electron, WebView2, terminals) still qualify. Games generally satisfy neither.
pub fn is_text_field() -> bool {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return false;
        }
        let thread_id = GetWindowThreadProcessId(hwnd, None);
        let mut gti = GUITHREADINFO {
            cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
            ..Default::default()
        };
        if GetGUIThreadInfo(thread_id, &mut gti).is_ok() {
            if !gti.hwndCaret.is_invalid() {
                return true;
            }
            if hwnd_or_ancestor_is_text_capable(gti.hwndFocus) {
                return true;
            }
        }
        hwnd_or_ancestor_is_text_capable(hwnd)
    }
}
