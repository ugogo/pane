//! How the image editor was left.

use serde::{Deserialize, Serialize};

/// The page knows the tools and the backgrounds, and ignores a name that it does not.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct EditorSettings {
    pub tool: String,
    pub color: String,
    pub stroke_width: u32,
    pub padding: u32,
    pub background: String,
}

impl Default for EditorSettings {
    fn default() -> Self {
        Self {
            tool: "crop".into(),
            color: "#f43f5e".into(),
            stroke_width: 8,
            padding: 0,
            background: String::new(),
        }
    }
}
