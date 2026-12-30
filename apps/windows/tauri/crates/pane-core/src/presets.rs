//! Lists of presets that the user saves under a name. Names ignore case.

use std::sync::{Mutex, MutexGuard};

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
fn upsert<T: Named>(presets: &mut Vec<T>, preset: T) {
    match presets
        .iter_mut()
        .find(|existing| is_named(*existing, preset.name()))
    {
        Some(existing) => *existing = preset,
        None => presets.push(preset),
    }
}

/// The presets that were deleted or replaced since Pane started, so that the user
/// can take that back.
pub struct Undo<T>(Mutex<Vec<Lost<T>>>);

#[derive(Clone)]
enum Lost<T> {
    /// With the place where it stood.
    Deleted(usize, T),
    Replaced(T),
}

impl<T> Lost<T> {
    fn preset(&self) -> &T {
        match self {
            Self::Deleted(_, preset) | Self::Replaced(preset) => preset,
        }
    }
}

impl<T: Named + Clone + DeserializeOwned + Serialize> Undo<T> {
    pub const fn new() -> Self {
        Self(Mutex::new(Vec::new()))
    }

    /// Replaces the preset with the same name, or adds a new one. Returns every
    /// preset.
    pub fn save(&self, saved: &StoredValue<Vec<T>>, preset: T) -> Result<Vec<T>> {
        let replaced = find(&saved.get(), preset.name()).ok().cloned();
        let presets = saved.update(|presets| upsert(presets, preset))?;

        self.lost().extend(replaced.map(Lost::Replaced));
        Ok(presets)
    }

    /// Returns the presets that are left.
    pub fn delete(&self, saved: &StoredValue<Vec<T>>, name: &str) -> Result<Vec<T>> {
        let presets = saved.get();

        let Some(at) = presets.iter().position(|preset| is_named(preset, name)) else {
            return Ok(presets);
        };

        let left = saved.update(|presets| drop(presets.remove(at)))?;
        self.lost().push(Lost::Deleted(at, presets[at].clone()));
        Ok(left)
    }

    /// Puts the preset back as it was. Returns every preset.
    pub fn restore(&self, saved: &StoredValue<Vec<T>>, name: &str) -> Result<Vec<T>> {
        let mut lost = self.lost();

        let last = lost
            .iter()
            .rposition(|lost| is_named(lost.preset(), name))
            .ok_or_else(|| not_found(name))?;

        let presets = match lost[last].clone() {
            Lost::Deleted(..) if find(&saved.get(), name).is_ok() => {
                return Err(Error::new(
                    ErrorCode::InvalidInput,
                    format!("There is already another preset \"{name}\"."),
                ));
            }
            Lost::Deleted(at, preset) => {
                saved.update(|presets| presets.insert(at.min(presets.len()), preset))?
            }
            Lost::Replaced(preset) => saved.update(|presets| upsert(presets, preset))?,
        };

        lost.remove(last);
        Ok(presets)
    }

    fn lost(&self) -> MutexGuard<'_, Vec<Lost<T>>> {
        self.0.lock().unwrap()
    }
}

impl<T: Named + Clone + DeserializeOwned + Serialize> Default for Undo<T> {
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
        let undo = Undo::new();

        let left = vec![preset("Day", 1), preset("Film", 3)];
        assert_eq!(undo.delete(&saved, "NIGHT"), Ok(left.clone()));
        assert_eq!(undo.delete(&saved, "Night"), Ok(left));

        assert_eq!(undo.restore(&saved, "Night"), Ok(all.clone()));
        assert!(undo.restore(&saved, "Night").is_err());
        assert_eq!(saved.get(), all);
    }

    #[test]
    fn a_deleted_preset_never_replaces_a_newer_one() {
        let saved = StoredValue::<Vec<Preset>>::open(temp_folder().join("presets.json"));
        let undo = Undo::new();

        saved.update(|all| all.push(preset("Day", 1))).unwrap();
        undo.delete(&saved, "Day").unwrap();
        saved.update(|all| all.push(preset("day", 2))).unwrap();

        assert!(undo.restore(&saved, "Day").is_err());
        assert_eq!(saved.get(), [preset("day", 2)]);
    }

    #[test]
    fn a_replaced_preset_gets_its_old_values_back() {
        let saved = StoredValue::<Vec<Preset>>::open(temp_folder().join("presets.json"));
        let undo = Undo::new();

        undo.save(&saved, preset("Day", 1)).unwrap();
        undo.save(&saved, preset("Night", 1)).unwrap();
        assert!(undo.restore(&saved, "Day").is_err(), "it was new");

        undo.save(&saved, preset("day", 2)).unwrap();
        let restored = undo.restore(&saved, "day").unwrap();
        assert_eq!(restored, [preset("Day", 1), preset("Night", 1)]);

        // Each undo takes back the last thing that happened to it.
        undo.save(&saved, preset("Day", 2)).unwrap();
        undo.delete(&saved, "Day").unwrap();
        assert_eq!(undo.restore(&saved, "Day").unwrap()[0], preset("Day", 2));
        assert_eq!(undo.restore(&saved, "Day").unwrap()[0], preset("Day", 1));
    }

    #[test]
    fn names_are_trimmed_and_cannot_be_empty() {
        assert_eq!(clean_name(" Night "), Ok("Night".into()));
        assert!(clean_name(" ").is_err());
    }
}
