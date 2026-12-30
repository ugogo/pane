use std::fmt;

use serde::Serialize;

pub type Result<T, E = Error> = std::result::Result<T, E>;

/// Why something failed. The UI receives both fields: `message` is for people,
/// `code` is for programs and does not change when the text does.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Error {
    pub code: ErrorCode,
    pub message: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ErrorCode {
    /// Any failure without a more precise code, usually reported by Windows or
    /// a device.
    Failed,
    InvalidInput,
    /// The window may not call this command.
    NotAllowed,
    /// The device is unplugged or switched off.
    NotConnected,
    /// The preset, monitor or capture does not exist, or no longer does.
    NotFound,
    /// A settings file could not be saved.
    NotSaved,
    /// Windows refused the shortcut, usually because another app has it, or
    /// another action in Pane uses it.
    ShortcutUnavailable,
    /// The device or this system cannot do it.
    Unsupported,
}

impl Error {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    /// For `map_err`, when there is no more precise code.
    pub fn failed(error: impl fmt::Display) -> Self {
        Self::new(ErrorCode::Failed, error.to_string())
    }
}

impl std::error::Error for Error {}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl From<String> for Error {
    fn from(message: String) -> Self {
        Self::new(ErrorCode::Failed, message)
    }
}

impl From<&str> for Error {
    fn from(message: &str) -> Self {
        Self::new(ErrorCode::Failed, message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reaches_the_ui_with_its_code_and_message() {
        let error = Error::new(ErrorCode::NotConnected, "Unplugged.");

        assert_eq!(
            serde_json::to_string(&error).unwrap(),
            r#"{"code":"notConnected","message":"Unplugged."}"#
        );
    }
}
