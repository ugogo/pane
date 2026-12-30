//! Monitor controls and the presets that set them.

use serde::{Deserialize, Serialize};

use crate::presets::{clean_name, Named};
use crate::Result;

mod service;

pub use service::{MonitorDriver, Monitors, Screen};

/// What Pane can change on a monitor. The gains set the white balance.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MonitorControl {
    Brightness,
    Contrast,
    RedGain,
    GreenGain,
    BlueGain,
}

impl MonitorControl {
    pub const ALL: [Self; 5] = [
        Self::Brightness,
        Self::Contrast,
        Self::RedGain,
        Self::GreenGain,
        Self::BlueGain,
    ];
}

/// The state of one control on a monitor.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorFeature {
    pub value: u16,
    pub max: u16,
    /// False when the monitor doesn't expose this control.
    pub supported: bool,
}

impl MonitorFeature {
    /// The monitor's own value for a percentage of this control's range.
    pub fn from_pct(&self, pct: u8) -> u16 {
        let pct = u32::from(pct.min(100));

        ((pct * u32::from(self.max) + 50) / 100) as u16
    }

    /// The current value moved by `delta`, kept in range.
    pub fn stepped(&self, delta: i32) -> u16 {
        i32::from(self.value)
            .saturating_add(delta)
            .clamp(0, i32::from(self.max)) as u16
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    /// Enumeration index as a string — stable within a session.
    pub id: String,
    pub name: String,
    /// False when the monitor has not answered yet. Its values then mean
    /// nothing, and the UI should read again instead of showing them.
    pub ready: bool,
    pub brightness: MonitorFeature,
    pub contrast: MonitorFeature,
    pub red_gain: MonitorFeature,
    pub green_gain: MonitorFeature,
    pub blue_gain: MonitorFeature,
}

impl MonitorInfo {
    fn feature(&mut self, control: MonitorControl) -> &mut MonitorFeature {
        match control {
            MonitorControl::Brightness => &mut self.brightness,
            MonitorControl::Contrast => &mut self.contrast,
            MonitorControl::RedGain => &mut self.red_gain,
            MonitorControl::GreenGain => &mut self.green_gain,
            MonitorControl::BlueGain => &mut self.blue_gain,
        }
    }
}

/// A reusable target, stored as percentages so it applies across monitors with
/// different ranges.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorPreset {
    pub name: String,
    pub brightness_pct: u8,
    pub contrast_pct: u8,
    #[serde(default = "full")]
    pub red_gain_pct: u8,
    #[serde(default = "full")]
    pub green_gain_pct: u8,
    #[serde(default = "full")]
    pub blue_gain_pct: u8,
}

fn full() -> u8 {
    100
}

impl Named for MonitorPreset {
    fn name(&self) -> &str {
        &self.name
    }
}

impl MonitorPreset {
    fn pct(&self, control: MonitorControl) -> u8 {
        match control {
            MonitorControl::Brightness => self.brightness_pct,
            MonitorControl::Contrast => self.contrast_pct,
            MonitorControl::RedGain => self.red_gain_pct,
            MonitorControl::GreenGain => self.green_gain_pct,
            MonitorControl::BlueGain => self.blue_gain_pct,
        }
    }

    /// Trim the name and cap every percentage at 100. Fails on an empty name.
    pub fn validated(self) -> Result<Self> {
        Ok(Self {
            name: clean_name(&self.name)?,
            brightness_pct: self.brightness_pct.min(100),
            contrast_pct: self.contrast_pct.min(100),
            red_gain_pct: self.red_gain_pct.min(100),
            green_gain_pct: self.green_gain_pct.min(100),
            blue_gain_pct: self.blue_gain_pct.min(100),
        })
    }
}

/// The presets a new user starts with.
pub fn default_presets() -> Vec<MonitorPreset> {
    vec![
        MonitorPreset {
            name: "Day".into(),
            brightness_pct: 100,
            contrast_pct: 80,
            red_gain_pct: 100,
            green_gain_pct: 100,
            blue_gain_pct: 100,
        },
        // Dim, low-contrast and warm (red full, green eased, blue pulled down) —
        // an amber white point that replaces the old Windows Night Light toggle.
        MonitorPreset {
            name: "Night".into(),
            brightness_pct: 30,
            contrast_pct: 50,
            red_gain_pct: 100,
            green_gain_pct: 72,
            blue_gain_pct: 32,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feature(value: u16, max: u16) -> MonitorFeature {
        MonitorFeature {
            value,
            max,
            supported: true,
        }
    }

    #[test]
    fn percentages_scale_to_the_monitor_range() {
        assert_eq!(feature(0, 100).from_pct(30), 30);
        assert_eq!(feature(0, 255).from_pct(50), 128);
        assert_eq!(feature(0, 80).from_pct(200), 80);
        assert_eq!(feature(0, u16::MAX).from_pct(100), u16::MAX);
    }

    #[test]
    fn steps_stay_in_range() {
        assert_eq!(feature(50, 100).stepped(10), 60);
        assert_eq!(feature(95, 100).stepped(10), 100);
        assert_eq!(feature(5, 100).stepped(-10), 0);
        assert_eq!(feature(5, 100).stepped(i32::MAX), 100);
    }

    #[test]
    fn reads_a_preset_without_the_newer_fields() {
        let json = r#"{"name":"Day","brightnessPct":100,"contrastPct":80}"#;
        let preset: MonitorPreset = serde_json::from_str(json).unwrap();

        assert_eq!(preset, default_presets()[0]);
    }

    #[test]
    fn validating_trims_the_name_and_caps_percentages() {
        let day = &default_presets()[0];

        let typed = MonitorPreset {
            name: " Day ".into(),
            brightness_pct: 250,
            ..day.clone()
        };

        assert_eq!(typed.validated().as_ref(), Ok(day));

        let unnamed = MonitorPreset {
            name: " ".into(),
            ..day.clone()
        };

        assert!(unnamed.validated().is_err());
    }
}
