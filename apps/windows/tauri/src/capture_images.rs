//! Serves the images of a capture to the windows that show them, at
//! `http://capture.localhost/<id>/<view>`. Only Pane's own windows can open this
//! address. An `<img>` reads it without the detour of base64 text in a command.

use pane_core::capture::{Capture, View};
use pane_core::problem;
use pane_core::{ErrorCode, Result};
use tauri::http::{header, Request, Response, StatusCode};
use tauri::{UriSchemeContext, UriSchemeResponder, Wry};

use crate::popups::Popup;
use crate::services::captures::captures;

/// Also in the content security policy, in `tauri.conf.json`.
pub const SCHEME: &str = "capture";

pub fn url(capture: &Capture, view: View) -> String {
    format!("http://{SCHEME}.localhost/{}/{}", capture.id(), name(view))
}

fn name(view: View) -> &'static str {
    match view {
        View::Card => "card",
        View::Zoom => "zoom",
        View::Editor => "editor",
    }
}

/// The only image that a window may read, like the commands it may call.
fn view_of(window: &str) -> Option<View> {
    [
        (Popup::CapturePreview, View::Card),
        (Popup::CaptureZoom, View::Zoom),
        (Popup::ImageEditor, View::Editor),
    ]
    .into_iter()
    .find_map(|(popup, view)| (popup.label() == window).then_some(view))
}

/// The number of the capture in a path such as `/12/card`.
fn capture_id(path: &str, view: View) -> Option<u64> {
    let (id, asked) = path.strip_prefix('/')?.split_once('/')?;

    (asked == name(view)).then(|| id.parse().ok())?
}

pub fn respond(
    context: UriSchemeContext<'_, Wry>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let view = view_of(context.webview_label());
    let asked = view.and_then(|view| Some((capture_id(request.uri().path(), view)?, view)));

    // This runs on the main thread, and an image can take a while.
    tauri::async_runtime::spawn_blocking(move || {
        responder.respond(match asked {
            Some((id, view)) => response(captures().find(id).and_then(|c| c.view(view))),
            None => empty(StatusCode::FORBIDDEN),
        });
    });
}

fn response(image: Result<Vec<u8>>) -> Response<Vec<u8>> {
    match image {
        Ok(png) => Response::builder()
            .header(header::CONTENT_TYPE, "image/png")
            // The numbers start again when Pane does.
            .header(header::CACHE_CONTROL, "no-store")
            // Without this, the editor could draw the image but not save it.
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .body(png)
            .expect("the headers are valid"),
        Err(error) if error.code == ErrorCode::NotFound => empty(StatusCode::NOT_FOUND),
        Err(error) => {
            problem!("[capture] could not make an image: {error}");
            empty(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

fn empty(status: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = status;
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_reads_only_its_own_view() {
        assert_eq!(view_of("capture-preview"), Some(View::Card));
        assert_eq!(view_of("main"), None);
        assert_eq!(capture_id("/12/card", View::Card), Some(12));
        assert_eq!(capture_id("/12/editor", View::Card), None);
        assert_eq!(capture_id("/x/card", View::Card), None);
        assert_eq!(capture_id("/12", View::Card), None);
    }
}
