//! Lights: the kinds Pane can control, their last state, and presets.

mod id;
mod presets;
mod service;
mod state;

pub use id::LightId;
pub use presets::{LightPreset, LightPresetTarget};
pub use service::{Light, LightChange, LightDriver, LightScan, Lights, Outcomes};
pub use state::{LightState, LightStates};

fn full_brightness() -> f64 {
    1.0
}

fn on() -> bool {
    true
}
