//! What Pane remembers about lights: the last state of each one, and presets.

mod presets;
mod state;

pub use presets::{Preset, Target};
pub use state::{LightState, LightStates};

fn full_brightness() -> f64 {
    1.0
}

fn on() -> bool {
    true
}
