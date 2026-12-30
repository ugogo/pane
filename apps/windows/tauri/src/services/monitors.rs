use std::sync::LazyLock;

use pane_core::display::{MonitorPresetResult, Monitors};
use pane_core::{presets, Result};

use crate::platform::monitors::DdcMonitors;
use crate::settings::settings;

/// The connected monitors. Calls block: run them on the `MONITORS` queue.
pub fn monitors() -> &'static Monitors {
    static MONITORS: LazyLock<Monitors> = LazyLock::new(|| Monitors::new(Box::new(DdcMonitors)));

    &MONITORS
}

pub fn apply_preset(name: &str) -> Result<MonitorPresetResult> {
    let presets = settings().monitor_presets.get();
    Ok(monitors().apply(presets::find(&presets, name)?))
}
