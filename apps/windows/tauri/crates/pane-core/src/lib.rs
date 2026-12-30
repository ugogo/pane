//! Pane's models and rules. Nothing here depends on Tauri or Windows, so it
//! builds and its tests run on any system.

mod error;

pub mod accents;
pub mod audio;
pub mod capture;
pub mod capture_files;
pub mod display;
pub mod editor;
pub mod hotkeys;
pub mod lights;
pub mod placement;
pub mod presets;
pub mod problems;
pub mod screen_sync;
pub mod settings;
pub mod sleep;
pub mod startup;
pub mod store;
pub mod strip;
pub mod tray;

pub use error::{Error, ErrorCode, Result};
