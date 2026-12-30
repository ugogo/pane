use crate::hardware::SYSTEM;
use pane_core::Result;

/// Windows returns from the sleep request only after the PC wakes up.
#[tauri::command]
pub async fn sleep_computer() -> Result<()> {
    SYSTEM.run(request_sleep).await
}

#[cfg(windows)]
fn request_sleep() -> Result<()> {
    use windows::Win32::System::Power::SetSuspendState;

    let slept = unsafe { SetSuspendState(false, false, false) };
    if slept {
        Ok(())
    } else {
        Err(format!(
            "Windows refused the sleep request: {}",
            std::io::Error::last_os_error()
        )
        .into())
    }
}

#[cfg(not(windows))]
fn request_sleep() -> Result<()> {
    Err("Sleep is only implemented on Windows.".into())
}
