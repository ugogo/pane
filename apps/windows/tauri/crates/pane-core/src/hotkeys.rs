//! The shortcuts the user chose for captures.

use serde::{Deserialize, Serialize};

use crate::{Error, ErrorCode, Result};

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

/// Refuses a key that would stop typing in every app, such as `A`, `Shift+A` or
/// `Tab`. Function keys type nothing, so they may stand alone.
pub fn check(accelerator: &str) -> Result<()> {
    let mut keys = accelerator.split('+').map(str::trim).rev();
    let key = keys.next().unwrap_or_default();
    let has_modifier = keys.any(|modifier| !modifier.eq_ignore_ascii_case("shift"));

    let is_function_key = key
        .strip_prefix('F')
        .and_then(|number| number.parse::<u8>().ok())
        .is_some_and(|number| (1..=24).contains(&number));

    if has_modifier || is_function_key {
        return Ok(());
    }

    Err(Error::new(
        ErrorCode::InvalidInput,
        "Add Ctrl, Alt or the Windows key. Only F1 to F24 work without one.",
    ))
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
    fn refuses_a_key_that_people_type_with() {
        for typed in ["A", "Shift+A", "Tab", "Space", "num1", "Up", "F", "F25", ""] {
            assert!(check(typed).is_err(), "{typed}");
        }

        for shortcut in [
            "Ctrl+A",
            "CmdOrCtrl+Shift+4",
            "Super+Up",
            "Alt+Tab",
            "F9",
            "Shift+F24",
        ] {
            assert!(check(shortcut).is_ok(), "{shortcut}");
        }
    }

    #[test]
    fn a_blank_shortcut_counts_as_none() {
        let mut settings = Settings::default();
        settings.set(CaptureAction::Area, Some(" ".into()));

        assert_eq!(settings.get(CaptureAction::Area), None);
    }
}
