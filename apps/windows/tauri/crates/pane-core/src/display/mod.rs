//! Monitor controls and the presets that set them.

use serde::{Deserialize, Serialize};

use crate::presets::Named;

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
    /// `None` when there is nothing to read.
    pub fn pct(&self) -> Option<u8> {
        if !self.supported || self.max == 0 {
            return None;
        }

        let max = u32::from(self.max);
        let pct = (u32::from(self.value) * 100 + max / 2) / max;
        Some(pct.min(100) as u8)
    }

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
/// different ranges. It leaves a control alone when it has no value for it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorPreset {
    pub name: String,
    pub brightness_pct: Option<u8>,
    pub contrast_pct: Option<u8>,
    #[serde(default = "full")]
    pub red_gain_pct: Option<u8>,
    #[serde(default = "full")]
    pub green_gain_pct: Option<u8>,
    #[serde(default = "full")]
    pub blue_gain_pct: Option<u8>,
}

/// For the files from before Pane could change the white balance.
fn full() -> Option<u8> {
    Some(100)
}

/// What applying a preset led to.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorPresetResult {
    pub monitors: Vec<MonitorInfo>,
    /// The names of the monitors that did not accept every value.
    pub refused: Vec<String>,
}

impl Named for MonitorPreset {
    fn name(&self) -> &str {
        &self.name
    }
}

impl MonitorPreset {
    fn pct(&self, control: MonitorControl) -> Option<u8> {
        match control {
            MonitorControl::Brightness => self.brightness_pct,
            MonitorControl::Contrast => self.contrast_pct,
            MonitorControl::RedGain => self.red_gain_pct,
            MonitorControl::GreenGain => self.green_gain_pct,
            MonitorControl::BlueGain => self.blue_gain_pct,
        }
    }
}

/// The presets a new user starts with.
pub fn default_presets() -> Vec<MonitorPreset> {
    vec![
        MonitorPreset {
            name: "Day".into(),
            brightness_pct: Some(100),
            contrast_pct: Some(80),
            red_gain_pct: Some(100),
            green_gain_pct: Some(100),
            blue_gain_pct: Some(100),
        },
        // Dim, low-contrast and warm (red full, green eased, blue pulled down) —
        // an amber white point that replaces the old Windows Night Light toggle.
        MonitorPreset {
            name: "Night".into(),
            brightness_pct: Some(30),
            contrast_pct: Some(50),
            red_gain_pct: Some(100),
            green_gain_pct: Some(72),
            blue_gain_pct: Some(32),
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
    fn keeps_a_control_without_a_value() {
        let preset = MonitorPreset {
            contrast_pct: None,
            blue_gain_pct: None,
            ..default_presets()[1].clone()
        };

        let json = serde_json::to_string(&preset).unwrap();

        assert_eq!(
            serde_json::from_str::<MonitorPreset>(&json).unwrap(),
            preset
        );
    }

    #[test]
    fn a_value_reads_as_a_percentage() {
        assert_eq!(feature(70, 200).pct(), Some(35));
        assert_eq!(feature(0, 0).pct(), None);
        assert_eq!(MonitorFeature::default().pct(), None);
    }
}
