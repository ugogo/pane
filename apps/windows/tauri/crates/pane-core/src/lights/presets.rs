use serde::{Deserialize, Serialize};

use super::LightId;
use crate::presets::{clean_name, Named};
use crate::{Error, ErrorCode, Result};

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

impl LightPreset {
    /// Trim the texts and bring the brightness into range. Fails on an empty
    /// name or light key.
    pub fn validated(self) -> Result<Self> {
        let name = clean_name(&self.name)?;

        let targets = self
            .targets
            .into_iter()
            .map(LightPresetTarget::validated)
            .collect::<Result<_, _>>()?;

        Ok(Self { name, targets })
    }
}

impl LightPresetTarget {
    fn validated(self) -> Result<Self> {
        let key = self.key.trimmed();

        if key.driver().is_empty() {
            return Err(Error::new(
                ErrorCode::InvalidInput,
                "preset target key cannot be empty",
            ));
        }

        let brightness = if self.brightness.is_finite() {
            self.brightness.clamp(0.0, 1.0)
        } else {
            super::full_brightness()
        };

        Ok(Self {
            key,
            brightness,
            ..self
        })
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

    #[test]
    fn validating_trims_texts_and_limits_brightness() {
        let validated = |brightness| preset(" Night ", " msi ", brightness).validated();

        assert_eq!(validated(2.0), Ok(preset("Night", "msi", 1.0)));
        assert_eq!(validated(-1.0), Ok(preset("Night", "msi", 0.0)));
        assert_eq!(validated(f64::NAN), Ok(preset("Night", "msi", 1.0)));
    }

    #[test]
    fn rejects_empty_names_and_target_keys() {
        assert!(preset(" ", "dxlight", 0.5).validated().is_err());
        assert!(preset("Night", " ", 0.5).validated().is_err());
    }
}
