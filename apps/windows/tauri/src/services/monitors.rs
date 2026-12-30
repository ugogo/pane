use std::sync::LazyLock;

use pane_core::display::Monitors;

use crate::platform::monitors::DdcMonitors;

/// The connected monitors. Calls block: run them on the `MONITORS` queue.
pub fn monitors() -> &'static Monitors {
    static MONITORS: LazyLock<Monitors> = LazyLock::new(|| Monitors::new(Box::new(DdcMonitors)));

    &MONITORS
}
