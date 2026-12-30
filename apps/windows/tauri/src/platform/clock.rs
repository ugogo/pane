use pane_core::capture_files::LocalTime;
use windows::Win32::System::SystemInformation::GetLocalTime;

pub fn now() -> LocalTime {
    // SAFETY: it only returns a value.
    let time = unsafe { GetLocalTime() };

    LocalTime {
        year: time.wYear,
        month: time.wMonth,
        day: time.wDay,
        hour: time.wHour,
        minute: time.wMinute,
        second: time.wSecond,
    }
}
