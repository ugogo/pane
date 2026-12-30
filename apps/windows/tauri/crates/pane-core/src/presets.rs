//! Lists of presets that the user saves under a name. Names ignore case.

use std::sync::Mutex;

use serde::{de::DeserializeOwned, Serialize};

use crate::store::StoredValue;
use crate::{Error, ErrorCode, Result};

pub trait Named {
    fn name(&self) -> &str;
}

pub fn find<'a, T: Named>(presets: &'a [T], name: &str) -> Result<&'a T> {
    presets
        .iter()
        .find(|preset| is_named(*preset, name))
        .ok_or_else(|| not_found(name))
}

fn not_found(name: &str) -> Error {
    Error::new(ErrorCode::NotFound, format!("preset '{name}' not found"))
}

/// Replace the preset with the same name, or add a new one at the end.
pub fn upsert<T: Named>(presets: &mut Vec<T>, preset: T) {
    match presets
        .iter_mut()
        .find(|existing| is_named(*existing, preset.name()))
    {
        Some(existing) => *existing = preset,
        None => presets.push(preset),
    }
}

/// The presets that were deleted since Pane started, and where each one stood, so
/// that the user can take a deletion back.
pub struct Deleted<T>(Mutex<Vec<(usize, T)>>);

impl<T: Named + Clone + DeserializeOwned + Serialize> Deleted<T> {
    pub const fn new() -> Self {
        Self(Mutex::new(Vec::new()))
    }

    /// Returns the presets that are left.
    pub fn delete(&self, saved: &StoredValue<Vec<T>>, name: &str) -> Result<Vec<T>> {
        let presets = saved.get();

        let Some(at) = presets.iter().position(|preset| is_named(preset, name)) else {
            return Ok(presets);
        };

        let left = saved.update(|presets| drop(presets.remove(at)))?;
        self.0.lock().unwrap().push((at, presets[at].clone()));
        Ok(left)
    }

    /// Puts the preset back as it was. Returns every preset.
    pub fn restore(&self, saved: &StoredValue<Vec<T>>, name: &str) -> Result<Vec<T>> {
        if find(&saved.get(), name).is_ok() {
            return Err(Error::new(
                ErrorCode::InvalidInput,
                format!("There is already another preset \"{name}\"."),
            ));
        }

        let mut deleted = self.0.lock().unwrap();

        let last = deleted
            .iter()
            .rposition(|(_, preset)| is_named(preset, name))
            .ok_or_else(|| not_found(name))?;

        let (at, preset) = deleted[last].clone();
        let presets = saved.update(|presets| presets.insert(at.min(presets.len()), preset))?;
        deleted.remove(last);
        Ok(presets)
    }
}

impl<T: Named + Clone + DeserializeOwned + Serialize> Default for Deleted<T> {
    fn default() -> Self {
        Self::new()
    }
}

/// The name without surrounding spaces, or an error when nothing is left.
pub fn clean_name(name: &str) -> Result<String> {
    match name.trim() {
        "" => Err(Error::new(
            ErrorCode::InvalidInput,
            "preset name cannot be empty",
        )),
        name => Ok(name.into()),
    }
}

fn is_named<T: Named>(preset: &T, name: &str) -> bool {
    preset.name().eq_ignore_ascii_case(name)
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::*;
    use crate::store::tests::temp_folder;

    #[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
    struct Preset(String, u8);

    fn preset(name: &str, value: u8) -> Preset {
        Preset(name.into(), value)
    }

    impl Named for Preset {
        fn name(&self) -> &str {
            &self.0
        }
    }

    #[test]
    fn upsert_replaces_in_place_or_adds_at_the_end() {
        let mut presets = vec![preset("Day", 1), preset("Night", 1)];

        upsert(&mut presets, preset("day", 2));
        upsert(&mut presets, preset("Film", 1));

        assert_eq!(
            presets,
            [preset("day", 2), preset("Night", 1), preset("Film", 1)]
        );
    }

    #[test]
    fn finds_by_name() {
        let presets = [preset("Day", 1), preset("Night", 2)];

        assert_eq!(find(&presets, "NIGHT"), Ok(&preset("Night", 2)));
        assert_eq!(
            find(&presets, "Film").unwrap_err().code,
            ErrorCode::NotFound
        );
    }

    #[test]
    fn a_deleted_preset_comes_back_where_it_was() {
        let saved = StoredValue::open(temp_folder().join("presets.json"));
        let all = vec![preset("Day", 1), preset("Night", 2), preset("Film", 3)];
        saved.update(|presets| *presets = all.clone()).unwrap();
        let deleted = Deleted::new();

        let left = vec![preset("Day", 1), preset("Film", 3)];
        assert_eq!(deleted.delete(&saved, "NIGHT"), Ok(left.clone()));
        assert_eq!(deleted.delete(&saved, "Night"), Ok(left));

        assert_eq!(deleted.restore(&saved, "Night"), Ok(all.clone()));
        assert!(deleted.restore(&saved, "Night").is_err());
        assert_eq!(saved.get(), all);
    }

    #[test]
    fn a_deleted_preset_never_replaces_a_newer_one() {
        let saved = StoredValue::<Vec<Preset>>::open(temp_folder().join("presets.json"));
        let deleted = Deleted::new();

        saved.update(|all| all.push(preset("Day", 1))).unwrap();
        deleted.delete(&saved, "Day").unwrap();
        saved.update(|all| all.push(preset("day", 2))).unwrap();

        assert!(deleted.restore(&saved, "Day").is_err());
        assert_eq!(saved.get(), [preset("day", 2)]);
    }

    #[test]
    fn names_are_trimmed_and_cannot_be_empty() {
        assert_eq!(clean_name(" Night "), Ok("Night".into()));
        assert!(clean_name(" ").is_err());
    }
}
