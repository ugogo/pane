use serde::{Deserialize, Serialize};

use super::{LightId, LightState};
use crate::presets::Named;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightPreset {
    pub name: String,
    #[serde(default)]
    pub targets: Vec<LightPresetTarget>,
}

/// What a preset does to one light.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightPresetTarget {
    pub key: LightId,
    pub r: u8,
    pub g: u8,
    pub b: u8,
    #[serde(default = "super::full_brightness")]
    pub brightness: f64,
    #[serde(default = "super::on")]
    pub on: bool,
}

impl Named for LightPreset {
    fn name(&self) -> &str {
        &self.name
    }
}

impl LightPresetTarget {
    pub fn new(key: LightId, state: LightState) -> Self {
        let LightState {
            r,
            g,
            b,
            brightness,
            on,
        } = state;

        Self {
            key,
            r,
            g,
            b,
            brightness,
            on,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn preset(name: &str, key: &str, brightness: f64) -> LightPreset {
        LightPreset {
            name: name.into(),
            targets: vec![LightPresetTarget {
                key: LightId::new(key),
                r: 255,
                g: 170,
                b: 96,
                brightness,
                on: true,
            }],
        }
    }

    #[test]
    fn keeps_the_file_format() {
        let json = r#"[{"name":"Night","targets":[{"key":"dxlight","r":255,"g":170,"b":96,"brightness":0.28,"on":true}]}]"#;
        let presets: Vec<LightPreset> = serde_json::from_str(json).unwrap();

        assert_eq!(presets, [preset("Night", "dxlight", 0.28)]);
        assert_eq!(serde_json::to_string(&presets).unwrap(), json);
    }

    #[test]
    fn reads_a_file_without_the_newer_fields() {
        let json = r#"{"name":"Night","targets":[{"key":"dxlight","r":255,"g":170,"b":96}]}"#;

        assert_eq!(
            serde_json::from_str::<LightPreset>(json).unwrap(),
            preset("Night", "dxlight", 1.0)
        );
    }
}
