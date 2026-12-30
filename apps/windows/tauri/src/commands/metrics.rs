use pane_core::problems::{self, Problem};
use pane_core::{Error, Result};
use serde::Serialize;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::State;

use crate::hardware::SYSTEM;

/// How long Pane took to start: from the very top of `run()` in lib.rs until the
/// page is ready. That covers Rust, the plugins, WebView2 and the first render.
pub struct StartTime {
    boot: Instant,
    took: OnceLock<Duration>,
}

impl StartTime {
    pub fn new(boot: Instant) -> Self {
        Self {
            boot,
            took: OnceLock::new(),
        }
    }

    /// Only the first call counts.
    pub fn page_ready(&self) {
        let _ = self.took.set(self.boot.elapsed());
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMetrics {
    /// OS process ID — cross-reference with Task Manager.
    pid: u32,
    /// `None` until the page is ready.
    startup_ms: Option<u64>,
    /// Physical RAM in the working set (bytes).
    working_set_bytes: u64,
    /// Working set in MB (pre-divided for the frontend).
    working_set_mb: f64,
    /// Virtual address space committed (bytes).
    virtual_memory_bytes: u64,
    /// Virtual memory in MB.
    virtual_memory_mb: f64,
}

#[tauri::command]
pub async fn get_process_metrics(start_time: State<'_, StartTime>) -> Result<ProcessMetrics> {
    let startup_ms = start_time.took.get().map(|took| took.as_millis() as u64);

    SYSTEM.run(move || read_process_metrics(startup_ms)).await
}

/// What went wrong in the background since Pane started, the latest first.
#[tauri::command]
pub fn get_recent_problems() -> Vec<Problem> {
    problems::recent()
}

fn read_process_metrics(startup_ms: Option<u64>) -> Result<ProcessMetrics> {
    let pid = std::process::id();

    let mut sys = System::new().map_err(Error::failed)?;
    sys.refresh_processes(ProcessesToUpdate::Some(&[Pid::from_u32(pid)]), true);

    let process = sys
        .process(Pid::from_u32(pid))
        .ok_or_else(|| "Process not found in system snapshot.".to_string())?;

    let working_set_bytes = process.memory();
    let virtual_memory_bytes = process.virtual_memory();

    Ok(ProcessMetrics {
        pid,
        startup_ms,
        working_set_bytes,
        working_set_mb: working_set_bytes as f64 / 1_048_576.0,
        virtual_memory_bytes,
        virtual_memory_mb: virtual_memory_bytes as f64 / 1_048_576.0,
    })
}
