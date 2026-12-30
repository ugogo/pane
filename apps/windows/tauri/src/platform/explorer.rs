use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;

use pane_core::{Error, Result};

/// Opens the folder of a file, with the file selected.
pub fn show_file(path: &Path) -> Result<()> {
    // Explorer reads the quotes itself, in a way that `arg` would not write them.
    Command::new("explorer")
        .raw_arg(format!("/select,\"{}\"", path.display()))
        .spawn()
        .map(drop)
        .map_err(Error::failed)
}
