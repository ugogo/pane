//! Lists of presets that the user saves under a name. Names ignore case.

use crate::{Error, ErrorCode, Result};

pub trait Named {
    fn name(&self) -> &str;
}

pub fn find<'a, T: Named>(presets: &'a [T], name: &str) -> Result<&'a T> {
    presets
        .iter()
        .find(|preset| is_named(*preset, name))
        .ok_or_else(|| Error::new(ErrorCode::NotFound, format!("preset '{name}' not found")))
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

pub fn remove<T: Named>(presets: &mut Vec<T>, name: &str) {
    presets.retain(|preset| !is_named(preset, name));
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
    use super::*;

    #[derive(Debug, PartialEq)]
    struct Preset(&'static str, u8);

    impl Named for Preset {
        fn name(&self) -> &str {
            self.0
        }
    }

    #[test]
    fn upsert_replaces_in_place_or_adds_at_the_end() {
        let mut presets = vec![Preset("Day", 1), Preset("Night", 1)];

        upsert(&mut presets, Preset("day", 2));
        upsert(&mut presets, Preset("Film", 1));

        assert_eq!(
            presets,
            [Preset("day", 2), Preset("Night", 1), Preset("Film", 1)]
        );
    }

    #[test]
    fn finds_and_removes_by_name() {
        let mut presets = vec![Preset("Day", 1), Preset("Night", 2)];
        assert_eq!(find(&presets, "NIGHT"), Ok(&Preset("Night", 2)));

        remove(&mut presets, "NIGHT");

        assert_eq!(presets, [Preset("Day", 1)]);
        assert_eq!(
            find(&presets, "Night").unwrap_err().code,
            ErrorCode::NotFound
        );
    }

    #[test]
    fn names_are_trimmed_and_cannot_be_empty() {
        assert_eq!(clean_name(" Night "), Ok("Night".into()));
        assert!(clean_name(" ").is_err());
    }
}
