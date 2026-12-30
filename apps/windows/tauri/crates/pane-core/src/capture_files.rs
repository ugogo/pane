//! Where captures are saved, and what their files are called.

use std::fmt;
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::{Error, ErrorCode, Result};

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
pub struct Settings {
    /// `None` is the desktop.
    #[serde(default)]
    pub folder: Option<PathBuf>,
}

/// The time on the clock of the user. It sorts by name, and has no colon because
/// Windows allows none in the name of a file.
#[derive(Clone, Copy, Debug)]
pub struct LocalTime {
    pub year: u16,
    pub month: u16,
    pub day: u16,
    pub hour: u16,
    pub minute: u16,
    pub second: u16,
}

impl fmt::Display for LocalTime {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self {
            year,
            month,
            day,
            hour,
            minute,
            second,
        } = self;

        write!(
            f,
            "{year:04}-{month:02}-{day:02} {hour:02}.{minute:02}.{second:02}"
        )
    }
}

/// Writes a new file and never replaces one. Returns its path.
pub fn save(folder: &Path, time: LocalTime, png: &[u8]) -> Result<PathBuf> {
    if !folder.is_dir() {
        return Err(Error::new(
            ErrorCode::NotFound,
            format!(
                "The folder {} is missing. Choose another one on the Capture page.",
                folder.display()
            ),
        ));
    }

    let mut path = folder.join(format!("Pane {time}.png"));
    let mut copy = 1;

    // Two captures can be saved in the same second.
    let mut file = loop {
        match File::create_new(&path) {
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {
                copy += 1;
                path = folder.join(format!("Pane {time} ({copy}).png"));
            }
            created => break created.map_err(Error::failed)?,
        }
    };

    if let Err(e) = file.write_all(png) {
        drop(file);
        let _ = fs::remove_file(&path);
        return Err(Error::failed(e));
    }

    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::temp_folder;

    const TIME: LocalTime = LocalTime {
        year: 2026,
        month: 1,
        day: 2,
        hour: 3,
        minute: 4,
        second: 5,
    };

    #[test]
    fn a_file_has_the_time_as_its_name_and_never_replaces_another() {
        let folder = temp_folder();
        fs::create_dir_all(&folder).unwrap();

        let first = save(&folder, TIME, b"one").unwrap();
        let second = save(&folder, TIME, b"two").unwrap();

        assert_eq!(first, folder.join("Pane 2026-01-02 03.04.05.png"));
        assert_eq!(second, folder.join("Pane 2026-01-02 03.04.05 (2).png"));
        assert_eq!(fs::read(first).unwrap(), b"one");
        assert_eq!(fs::read(second).unwrap(), b"two");
    }

    #[test]
    fn a_missing_folder_is_not_created() {
        let folder = temp_folder();

        assert_eq!(
            save(&folder, TIME, b"png").unwrap_err().code,
            ErrorCode::NotFound
        );
        assert!(!folder.exists());
    }
}
