//! Turns the lights off when the PC goes to sleep, and brings them back when it
//! wakes up. Their saved state stays as it was: a USB light that lost its power
//! would otherwise come back in the color of its firmware.
//!
//! Windows calls this on a thread of its own, and waits for it before it sleeps.

use std::ffi::c_void;
use std::ptr;
use std::sync::{mpsc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use pane_core::sleep::SleepCycle;
use pane_core::Result;
use windows::core::Result as WResult;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::Power::{
    PowerRegisterSuspendResumeNotification, DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS,
};
use windows::Win32::UI::WindowsAndMessaging::DEVICE_NOTIFY_CALLBACK;

use crate::hardware::LIGHTS;
use crate::services::lights::{lights, log_failures};
use crate::services::strip::strip;

fn cycle() -> MutexGuard<'static, SleepCycle> {
    static CYCLE: Mutex<SleepCycle> = Mutex::new(SleepCycle::new());

    CYCLE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// USB devices need a couple of seconds to come back. This is just enough for the
/// strip and Logitech devices, which are slower than keyboards.
const WAKE_DELAY: Duration = Duration::from_secs(3);

// PBT_* constants from WinUser.h. We hardcode rather than pull another
// windows-rs feature flag (Win32_System_SystemServices) just for two ints.
const PBT_APMRESUMEAUTOMATIC: u32 = 0x0012; // Wake from sleep / hibernation.
const PBT_APMRESUMESUSPEND: u32 = 0x0007; // Resume after user activity.
const PBT_APMSUSPEND: u32 = 0x0004; // System is about to suspend.

unsafe extern "system" fn on_power_event(
    _context: *const c_void,
    type_: u32,
    _setting: *const c_void,
) -> u32 {
    match type_ {
        PBT_APMSUSPEND => sleep(),
        // Both come for one wake-up.
        PBT_APMRESUMEAUTOMATIC | PBT_APMRESUMESUSPEND => wake(),
        _ => {}
    }

    0 // ERROR_SUCCESS
}

fn sleep() {
    cycle().sleep();

    // Right here: Windows may not run another thread in time.
    if let Err(e) = strip().sleep() {
        eprintln!("[sleep] could not turn off the strip: {e}");
    }

    let (tx, rx) = mpsc::channel();

    // Not on the lights queue: a slow job there must not delay sleep.
    tauri::async_runtime::spawn_blocking(move || {
        log_failures("turning off", lights().turn_all_off_until_restored());
        let _ = tx.send(());
    });

    if rx.recv_timeout(Duration::from_millis(1_800)).is_err() {
        eprintln!("[sleep] timed out waiting for lights to turn off");
    }
}

fn wake() {
    let Some(wake_up) = cycle().wake() else {
        return;
    };

    tauri::async_runtime::spawn(async {
        tokio::time::sleep(WAKE_DELAY).await;

        let restored: Result<()> = LIGHTS
            .run(|| {
                if cycle().is_current(wake_up) {
                    if let Err(e) = strip().wake() {
                        eprintln!("[wake] could not go on with screen sync: {e}");
                    }

                    log_failures("restoring", lights().restore_all());
                }

                Ok(())
            })
            .await;

        if let Err(e) = restored {
            eprintln!("[wake] could not restore the lights: {e}");
        }
    });
}

/// Register the callback. Safe to call once during app setup; subsequent
/// calls would just leak more handles without functional effect.
pub fn register() -> WResult<()> {
    // The params struct + the registration handle must live for the lifetime
    // of the process. We leak them deliberately — there is no clean shutdown
    // path here, and `PowerUnregisterSuspendResumeNotification` would only
    // matter for hot-unload scenarios that don't apply to a desktop app.
    let params = Box::leak(Box::new(DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
        Callback: Some(on_power_event),
        Context: ptr::null_mut(),
    }));
    let mut handle: *mut c_void = ptr::null_mut();
    unsafe {
        PowerRegisterSuspendResumeNotification(
            DEVICE_NOTIFY_CALLBACK,
            HANDLE(params as *mut _ as *mut c_void),
            &mut handle,
        )
        .ok()?;
    }
    Box::leak(Box::new(handle));
    Ok(())
}
