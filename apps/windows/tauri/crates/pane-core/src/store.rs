//! JSON settings files that survive crashes.
//!
//! [`save`] writes a temporary file and renames it over the old one, so a crash
//! or power loss leaves either the old settings or the new ones, never half a
//! file. A file that [`load`] could not read is renamed, not overwritten, by the
//! next [`save`]. [`StoredValue`] keeps the contents of one file in memory.

use std::collections::BTreeSet;
use std::ffi::OsString;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::{de::DeserializeOwned, Serialize};

use crate::{Error, ErrorCode, Result};

const RENAME_ATTEMPTS: u32 = 5;
const RENAME_RETRY_DELAY: Duration = Duration::from_millis(20);

/// Files that exist but failed to load. [`save`] holds this lock throughout, so
/// two saves cannot share a temporary file.
static UNREADABLE: Mutex<BTreeSet<PathBuf>> = Mutex::new(BTreeSet::new());

/// The contents of one settings file, read once and kept in memory.
pub struct StoredValue<T> {
    path: PathBuf,
    value: Mutex<T>,
}

impl<T: Clone + DeserializeOwned + Serialize> StoredValue<T> {
    /// Read the file, or start with `default` when there is none or it is
    /// unreadable.
    pub fn open_or(path: PathBuf, default: impl FnOnce() -> T) -> Self {
        let value = Mutex::new(load(&path).unwrap_or_else(default));
        Self { path, value }
    }

    pub fn open(path: PathBuf) -> Self
    where
        T: Default,
    {
        Self::open_or(path, T::default)
    }

    /// Like [`open`](Self::open), but start from the file at `old_path` as long
    /// as there is none at `path`.
    pub fn open_moved(path: PathBuf, old_path: Option<PathBuf>) -> Self
    where
        T: Default,
    {
        if path.exists() {
            return Self::open(path);
        }

        Self::open_or(path, || {
            old_path.and_then(|old| load(&old)).unwrap_or_default()
        })
    }

    pub fn get(&self) -> T {
        self.value.lock().unwrap().clone()
    }

    /// Change the value and save it. When saving fails, the old value stays.
    pub fn update(&self, change: impl FnOnce(&mut T)) -> Result<T> {
        let mut value = self.value.lock().unwrap();
        let mut changed = value.clone();
        change(&mut changed);

        save(&self.path, &changed)?;
        *value = changed.clone();
        Ok(changed)
    }

    /// Change the value, then try to save it. When saving fails, the change
    /// still holds until Pane closes.
    pub fn update_even_if_unsaved(&self, change: impl FnOnce(&mut T)) {
        let mut value = self.value.lock().unwrap();
        change(&mut value);

        if let Err(e) = save(&self.path, &*value) {
            crate::problem!("[store] {e}");
        }
    }
}

/// Read the settings at `path`. `None` means there are none, or that the file is
/// unreadable; the caller falls back to its defaults either way.
pub fn load<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let result = read(path);
    let mut unreadable = UNREADABLE.lock().unwrap();

    match result {
        Ok(value) => {
            unreadable.remove(path);
            value
        }
        Err(e) => {
            crate::problem!("[store] cannot read {}: {e}", path.display());
            unreadable.insert(path.to_path_buf());
            None
        }
    }
}

/// Replace the settings at `path`, creating its folder if needed. On error the
/// existing file is left as it was.
pub fn save<T: Serialize + ?Sized>(path: &Path, value: &T) -> Result<()> {
    let mut unreadable = UNREADABLE.lock().unwrap();
    let temporary = with_suffix(path, ".tmp");

    let result = write(&temporary, value).and_then(|()| {
        if unreadable.contains(path) {
            set_aside(path)?;
        }

        rename(&temporary, path)
    });

    match result {
        Ok(()) => {
            unreadable.remove(path);
            Ok(())
        }
        Err(e) => {
            let _ = fs::remove_file(&temporary);
            Err(Error::new(
                ErrorCode::NotSaved,
                format!("cannot save {}: {e}", path.display()),
            ))
        }
    }
}

fn read<T: DeserializeOwned>(path: &Path) -> io::Result<Option<T>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(serde_json::from_str(&text)?)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn write<T: Serialize + ?Sized>(path: &Path, value: &T) -> io::Result<()> {
    let text = serde_json::to_string_pretty(value)?;

    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }

    let mut file = File::create(path)?;
    file.write_all(text.as_bytes())?;
    // Without this, a power loss after the rename could still leave empty data.
    file.sync_all()
}

/// Rename an unreadable file to the first free `<name>.unreadable-<n>`.
fn set_aside(path: &Path) -> io::Result<()> {
    if !path.exists() {
        return Ok(());
    }

    let mut n = 1;
    let mut backup = with_suffix(path, ".unreadable-1");

    while backup.exists() {
        n += 1;
        backup = with_suffix(path, &format!(".unreadable-{n}"));
    }

    rename(path, &backup)?;
    crate::problem!("[store] kept unreadable file as {}", backup.display());
    Ok(())
}

/// Rename, retrying because Windows refuses while a virus scanner or indexer
/// has the file open.
fn rename(from: &Path, to: &Path) -> io::Result<()> {
    for _ in 1..RENAME_ATTEMPTS {
        if fs::rename(from, to).is_ok() {
            return Ok(());
        }

        thread::sleep(RENAME_RETRY_DELAY);
    }

    fs::rename(from, to)
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = OsString::from(path);
    name.push(suffix);
    PathBuf::from(name)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    /// A folder of this test's own, that does not exist yet.
    pub(crate) fn temp_folder() -> PathBuf {
        static NEXT: AtomicU32 = AtomicU32::new(0);

        let folder = std::env::temp_dir().join(format!(
            "pane-store-tests-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));

        let _ = fs::remove_dir_all(&folder);
        folder
    }

    fn temp_path() -> PathBuf {
        temp_folder().join("settings.json")
    }

    fn existing(text: &str) -> PathBuf {
        let path = temp_path();
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, text).unwrap();
        path
    }

    fn files(path: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(path.parent().unwrap())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();

        names.sort();
        names
    }

    #[test]
    fn saves_and_loads_without_leaving_other_files() {
        let path = temp_path();
        assert_eq!(load::<Vec<u8>>(&path), None);

        save(&path, &[1, 2]).unwrap();
        save(&path, &[3]).unwrap();

        assert_eq!(load(&path), Some(vec![3]));
        assert_eq!(files(&path), ["settings.json"]);
    }

    #[test]
    fn keeps_an_unreadable_file_when_saving_over_it() {
        let path = existing("[1, 2");
        assert_eq!(load::<Vec<u8>>(&path), None);
        assert_eq!(files(&path), ["settings.json"]);

        save(&path, &[3]).unwrap();

        assert_eq!(load(&path), Some(vec![3]));
        let backup = with_suffix(&path, ".unreadable-1");
        assert_eq!(fs::read_to_string(backup).unwrap(), "[1, 2");
    }

    #[test]
    fn never_overwrites_an_earlier_backup() {
        let path = existing("first");
        load::<Vec<u8>>(&path);
        save(&path, &[1]).unwrap();

        fs::write(&path, "second").unwrap();
        load::<Vec<u8>>(&path);
        save(&path, &[2]).unwrap();

        let backup = |n: u32| fs::read_to_string(with_suffix(&path, &format!(".unreadable-{n}")));
        assert_eq!(backup(1).unwrap(), "first");
        assert_eq!(backup(2).unwrap(), "second");
    }

    #[test]
    fn makes_no_backup_once_the_file_is_readable_again() {
        let path = existing("[1, 2");
        load::<Vec<u8>>(&path);
        fs::write(&path, "[1, 2]").unwrap();
        assert_eq!(load(&path), Some(vec![1, 2]));

        save(&path, &[3]).unwrap();

        assert_eq!(files(&path), ["settings.json"]);
    }

    #[test]
    fn a_failed_save_leaves_the_old_settings() {
        let path = existing("[1]");
        // A folder in the way makes creating the temporary file fail.
        fs::create_dir(with_suffix(&path, ".tmp")).unwrap();

        assert!(save(&path, &[2]).is_err());
        assert_eq!(load(&path), Some(vec![1]));
    }

    #[test]
    fn a_failed_update_keeps_the_old_value() {
        let path = existing("[1]");
        fs::create_dir(with_suffix(&path, ".tmp")).unwrap();
        let stored = StoredValue::<Vec<u8>>::open(path.clone());

        assert!(stored.update(|value| value.push(2)).is_err());
        assert_eq!(stored.get(), [1]);

        stored.update_even_if_unsaved(|value| value.push(2));
        assert_eq!(stored.get(), [1, 2]);
        assert_eq!(load(&path), Some(vec![1]));
    }

    #[test]
    fn a_moved_file_is_read_until_the_new_one_exists() {
        let old = existing("[1]");
        let path = temp_path();
        let open = || StoredValue::<Vec<u8>>::open_moved(path.clone(), Some(old.clone()));

        assert_eq!(open().get(), [1]);
        assert_eq!(open().update(|value| value.push(2)), Ok(vec![1, 2]));
        assert_eq!(open().get(), [1, 2]);

        // An unreadable new file must not bring the old settings back.
        fs::write(&path, "[1, 2").unwrap();
        assert!(open().get().is_empty());
        assert_eq!(load(&old), Some(vec![1]));
    }
}
