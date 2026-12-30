//! What the Sound page shows.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AudioDirection {
    Input,
    Output,
}

/// A speaker, headset or microphone that Windows lists as active.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevice {
    /// Windows' own id: opaque and stable.
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

/// The volume of the default device.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Volume {
    /// 0..1
    pub volume: f64,
    pub muted: bool,
}

/// Sent to the UI when the volume changes from anywhere.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeChange {
    pub direction: AudioDirection,
    #[serde(flatten)]
    pub volume: Volume,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_volume_change_is_one_flat_object() {
        let change = VolumeChange {
            direction: AudioDirection::Output,
            volume: Volume {
                volume: 0.25,
                muted: true,
            },
        };

        let expected = serde_json::json!({
            "direction": "output",
            "volume": 0.25,
            "muted": true,
        });

        assert_eq!(serde_json::to_value(change).unwrap(), expected);
    }
}
