//! The shortcuts the user chose for captures.

use serde::{Deserialize, Serialize};

/// The capture actions that can be bound to a global shortcut.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CaptureAction {
    Fullscreen,
    Area,
}

impl CaptureAction {
    pub const ALL: [Self; 2] = [Self::Fullscreen, Self::Area];

    pub fn as_str(self) -> &'static str {
        match self {
            CaptureAction::Fullscreen => "fullscreen",
            CaptureAction::Area => "area",
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub fullscreen: Option<String>,
    pub area: Option<String>,
}

impl Settings {
    pub fn get(&self, action: CaptureAction) -> Option<&str> {
        let accelerator = match action {
            CaptureAction::Fullscreen => &self.fullscreen,
            CaptureAction::Area => &self.area,
        };

        accelerator.as_deref().filter(|a| !a.trim().is_empty())
    }

    pub fn set(&mut self, action: CaptureAction, accelerator: Option<String>) {
        match action {
            CaptureAction::Fullscreen => self.fullscreen = accelerator,
            CaptureAction::Area => self.area = accelerator,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_file_format() {
        let json = r#"{"fullscreen":"Ctrl+1","area":null}"#;
        let settings: Settings = serde_json::from_str(json).unwrap();

        assert_eq!(settings.get(CaptureAction::Fullscreen), Some("Ctrl+1"));
        assert_eq!(settings.get(CaptureAction::Area), None);
        assert_eq!(serde_json::to_string(&settings).unwrap(), json);
    }

    #[test]
    fn a_blank_shortcut_counts_as_none() {
        let mut settings = Settings::default();
        settings.set(CaptureAction::Area, Some(" ".into()));

        assert_eq!(settings.get(CaptureAction::Area), None);
    }
}
