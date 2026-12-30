use std::sync::LazyLock;

use pane_core::lights::{LightState, Lights, Outcomes};
use pane_core::{presets, Result};

use crate::platform::dynamic_lighting::DynamicLighting;
use crate::platform::msi_light::MsiLight;
use crate::services::screen_sync;
use crate::services::strip::StripLight;
use crate::settings::settings;

/// Every light Pane can control. Calls block: run them on the `LIGHTS` queue.
pub fn lights() -> &'static Lights<'static> {
    static LIGHTS: LazyLock<Lights> = LazyLock::new(|| {
        // The Lights page lists them in this order.
        Lights::new(
            vec![
                Box::new(DynamicLighting),
                Box::new(MsiLight),
                Box::new(StripLight),
            ],
            &settings().light_states,
        )
    });

    &LIGHTS
}

pub fn apply_preset(name: &str) -> Result<Outcomes<LightState>> {
    let presets = settings().light_presets.get();
    Ok(lights().apply(presets::find(&presets, name)?))
}

/// Also stops screen sync, which would keep the strip on.
pub fn turn_all_off() -> Result<Outcomes<LightState>> {
    if screen_sync::is_running() {
        screen_sync::stop()?;
    }

    Ok(lights().turn_all_off())
}

pub fn log_failures(action: &str, outcomes: Outcomes) {
    for (id, outcome) in outcomes {
        if let Err(e) = outcome {
            eprintln!("[lights] {action} {id} failed: {e}");
        }
    }
}
