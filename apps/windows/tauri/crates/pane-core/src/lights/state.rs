use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use super::LightId;

/// The last state of every light Pane has set.
pub type LightStates = HashMap<LightId, LightState>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightState {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    #[serde(default = "super::full_brightness")]
    pub brightness: f64,
    /// Tracks the last explicit on/off intent. Apply-color counts as `on`;
    /// only an explicit "Off" button press sets `on=false` (preserving the
    /// last color so the user sees it pre-selected next time).
    #[serde(default = "super::on")]
    pub on: bool,
}

impl LightState {
    /// Mark the light off without forgetting its color, so the UI can still
    /// pre-select that color and a future Apply restores it.
    pub fn turn_off(&mut self) {
        self.on = false;
        self.brightness = 0.0;
    }
}

impl Default for LightState {
    fn default() -> Self {
        Self {
            r: 255,
            g: 255,
            b: 255,
            brightness: 1.0,
            on: true,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_file_without_the_newer_fields() {
        let states: LightStates =
            serde_json::from_str(r#"{"msi": {"r": 1, "g": 2, "b": 3}}"#).unwrap();

        let expected = LightState {
            r: 1,
            g: 2,
            b: 3,
            brightness: 1.0,
            on: true,
        };
        assert_eq!(states[&LightId::new("msi")], expected);
    }

    #[test]
    fn turning_off_keeps_the_color() {
        let mut state = LightState {
            r: 1,
            g: 2,
            b: 3,
            ..LightState::default()
        };

        state.turn_off();

        assert_eq!((state.r, state.g, state.b), (1, 2, 3));
        assert_eq!((state.on, state.brightness), (false, 0.0));
    }
}
