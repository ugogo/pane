//! Pane's models and rules. Nothing here depends on Tauri or Windows, so it
//! builds and its tests run on any system.

mod error;

pub mod accents;
pub mod audio;
pub mod capture;
pub mod display;
pub mod hotkeys;
pub mod lights;
pub mod placement;
pub mod presets;
pub mod screen_sync;
pub mod settings;
pub mod store;

pub use error::{Error, ErrorCode, Result};
