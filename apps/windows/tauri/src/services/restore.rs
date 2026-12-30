//! Gives the lights back what they showed, after Pane starts or the PC wakes up.
//! USB devices can take a while to come back, so what failed is tried again.

use pane_core::problem;
use std::time::Duration;

use pane_core::lights::LightId;
use pane_core::Result;
use tauri::AppHandle;

use crate::hardware::LIGHTS;
use crate::power_notify;
use crate::services::lights::{lights, log_failures};
use crate::services::screen_sync;

/// Before each further try.
const RETRY_AFTER: [Duration; 3] = [
    Duration::from_secs(3),
    Duration::from_secs(8),
    Duration::from_secs(15),
];

struct Attempt {
    failed: Vec<LightId>,
    sync: Result<bool>,
}

/// Ends early when the PC sleeps again: the next wake-up starts over.
pub async fn restore(app: AppHandle) {
    let awake = power_notify::awake();
    let mut waits = RETRY_AFTER.into_iter();
    let mut failed = None;

    loop {
        let only = failed.take();
        let handle = app.clone();

        let attempt = LIGHTS
            .run(move || {
                let is_current = awake.is_some() && power_notify::awake() == awake;
                Ok(is_current.then(|| try_once(&handle, only.as_deref())))
            })
            .await;

        let attempt = match attempt {
            Ok(Some(attempt)) => attempt,
            Ok(None) => return,
            Err(e) => return problem!("[restore] {e}"),
        };

        match &attempt.sync {
            // The Lights page may be open already.
            Ok(true) => screen_sync::show_state(&app),
            Ok(false) => {}
            Err(e) => problem!("[restore] could not go on with screen sync: {e}"),
        }

        if attempt.failed.is_empty() && attempt.sync.is_ok() {
            return;
        }

        let Some(wait) = waits.next() else { return };
        failed = Some(attempt.failed);
        tokio::time::sleep(wait).await;
    }
}

/// Only these lights, or all of them. Screen sync comes first, so that the strip
/// does not flash its own color.
fn try_once(app: &AppHandle, only: Option<&[LightId]>) -> Attempt {
    let sync = screen_sync::resume(app);

    let outcomes = match only {
        Some(ids) => lights().restore(ids),
        None => lights().restore_all(),
    };

    let failed = outcomes
        .iter()
        .filter(|(_, outcome)| outcome.is_err())
        .map(|(id, _)| id.clone())
        .collect();

    log_failures("restoring", outcomes);

    Attempt { failed, sync }
}
