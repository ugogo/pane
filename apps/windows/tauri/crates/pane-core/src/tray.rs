//! What each item of the tray menu does. An item only has a text to say which one it
//! is, so an action goes into it and comes back out of it.

#[derive(Clone, Debug, PartialEq)]
pub enum TrayAction {
    Show,
    CaptureArea,
    CaptureScreen,
    /// By name.
    MonitorPreset(String),
    /// By name.
    LightPreset(String),
    LightsOff,
    /// Turns it on or off.
    ScreenSync,
    /// By the id of the device.
    SoundOutput(String),
    Quit,
}

const MONITOR_PRESET: &str = "monitor-preset";
const LIGHT_PRESET: &str = "light-preset";
const SOUND_OUTPUT: &str = "sound-output";

impl TrayAction {
    pub fn id(&self) -> String {
        match self {
            Self::Show => "show".into(),
            Self::CaptureArea => "capture-area".into(),
            Self::CaptureScreen => "capture-screen".into(),
            Self::MonitorPreset(name) => format!("{MONITOR_PRESET}:{name}"),
            Self::LightPreset(name) => format!("{LIGHT_PRESET}:{name}"),
            Self::LightsOff => "lights-off".into(),
            Self::ScreenSync => "screen-sync".into(),
            Self::SoundOutput(device) => format!("{SOUND_OUTPUT}:{device}"),
            Self::Quit => "quit".into(),
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        if let Some((kind, target)) = id.split_once(':') {
            let target = target.to_string();

            return match kind {
                MONITOR_PRESET => Some(Self::MonitorPreset(target)),
                LIGHT_PRESET => Some(Self::LightPreset(target)),
                SOUND_OUTPUT => Some(Self::SoundOutput(target)),
                _ => None,
            };
        }

        [
            Self::Show,
            Self::CaptureArea,
            Self::CaptureScreen,
            Self::LightsOff,
            Self::ScreenSync,
            Self::Quit,
        ]
        .into_iter()
        .find(|action| action.id() == id)
    }
}

/// The text of an item. Windows would underline the letter after an `&`.
pub fn label(text: &str) -> String {
    text.replace('&', "&&")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_item_keeps_its_action() {
        for action in [
            TrayAction::Show,
            TrayAction::CaptureArea,
            TrayAction::CaptureScreen,
            TrayAction::MonitorPreset("Day: bright".into()),
            TrayAction::LightPreset("quit".into()),
            TrayAction::LightsOff,
            TrayAction::ScreenSync,
            TrayAction::SoundOutput("{0.0.0}.{a:b}".into()),
            TrayAction::Quit,
        ] {
            assert_eq!(TrayAction::from_id(&action.id()), Some(action));
        }

        assert_eq!(TrayAction::from_id("other"), None);
        assert_eq!(TrayAction::from_id("other:a"), None);
    }

    #[test]
    fn a_label_shows_an_ampersand() {
        assert_eq!(label("Film & TV"), "Film && TV");
    }
}
