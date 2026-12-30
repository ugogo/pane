//! Every setting Pane saves, one file each, all in one folder.

use std::path::Path;

use crate::store::StoredValue;
use crate::{
    accents, capture, capture_files, display, editor, hotkeys, lights, screen_sync, startup,
};

pub struct Settings {
    pub accents: StoredValue<accents::Settings>,
    pub capture_files: StoredValue<capture_files::Settings>,
    pub capture_hotkeys: StoredValue<hotkeys::Settings>,
    pub capture_options: StoredValue<capture::CaptureOptions>,
    pub editor: StoredValue<editor::EditorSettings>,
    /// The ids of sound devices.
    pub favorite_devices: StoredValue<Vec<String>>,
    pub last_run: StoredValue<startup::LastRun>,
    pub light_presets: StoredValue<Vec<lights::LightPreset>>,
    pub light_states: StoredValue<lights::LightStates>,
    pub monitor_presets: StoredValue<Vec<display::MonitorPreset>>,
    pub screen_sync: StoredValue<screen_sync::AmbientSettings>,
    pub screen_sync_switch: StoredValue<screen_sync::SyncSwitch>,
}

impl Settings {
    /// Read every file in `folder`. Pane used to keep two of them in
    /// `old_folder`. They are still read from there until they are saved again,
    /// and never deleted.
    pub fn open(folder: &Path, old_folder: Option<&Path>) -> Self {
        let moved = |name| {
            let old = old_folder.map(|folder| folder.join(name));
            (folder.join(name), old)
        };

        let (light_states, old_light_states) = moved("lights.json");
        let (screen_sync, old_screen_sync) = moved("ambient-sync.json");

        Self {
            accents: StoredValue::open(folder.join("accent-popup.json")),
            capture_files: StoredValue::open(folder.join("capture-files.json")),
            capture_hotkeys: StoredValue::open(folder.join("capture-hotkeys.json")),
            capture_options: StoredValue::open(folder.join("capture-options.json")),
            editor: StoredValue::open(folder.join("image-editor.json")),
            favorite_devices: StoredValue::open(folder.join("favorite-devices.json")),
            last_run: StoredValue::open(folder.join("last-run.json")),
            light_presets: StoredValue::open(folder.join("light-presets.json")),
            light_states: StoredValue::open_moved(light_states, old_light_states),
            monitor_presets: StoredValue::open_or(
                folder.join("monitor-presets.json"),
                display::default_presets,
            ),
            screen_sync: StoredValue::open_moved(screen_sync, old_screen_sync),
            screen_sync_switch: StoredValue::open(folder.join("screen-sync-switch.json")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::temp_folder;
    use std::fs;

    #[test]
    fn a_new_user_gets_the_defaults() {
        let folder = temp_folder();
        let settings = Settings::open(&folder, Some(&folder.join("old")));

        assert!(settings.accents.get().enabled);
        assert_eq!(settings.monitor_presets.get(), display::default_presets());
        assert_eq!(settings.light_presets.get(), []);
        assert!(settings.light_states.get().is_empty());
        assert_eq!(
            settings.screen_sync.get(),
            screen_sync::AmbientSettings::default()
        );
        assert!(!settings.screen_sync_switch.get().on);
        assert!(!folder.exists(), "reading must not write anything");
    }

    /// Files as Pane 2.0.0-beta.1 writes them.
    #[test]
    fn reads_the_files_of_the_previous_version() {
        let folder = temp_folder();
        let old = folder.join("old");
        fs::create_dir_all(&old).unwrap();
        let write = |folder: &Path, name, text| fs::write(folder.join(name), text).unwrap();

        write(&folder, "accent-popup.json", r#"{"enabled": false}"#);
        write(
            &folder,
            "capture-hotkeys.json",
            r#"{"fullscreen": "Ctrl+1", "area": null}"#,
        );
        write(
            &folder,
            "light-presets.json",
            r#"[{"name": "Film", "targets": [{"key": "msi", "r": 1, "g": 2, "b": 3, "brightness": 0.5, "on": true}]}]"#,
        );
        write(&folder, "monitor-presets.json", "[]");
        let lights = r#"{"dxlight": {"r": 1, "g": 2, "b": 3, "brightness": 0.0, "on": false}}"#;
        write(&old, "lights.json", lights);
        write(
            &old,
            "ambient-sync.json",
            r#"{"brightness": 0.4, "saturation": 1.5, "warmth": 1.0, "zones": 3, "fps": 30}"#,
        );

        let settings = Settings::open(&folder, Some(&old));

        assert!(!settings.accents.get().enabled);
        assert_eq!(
            settings.capture_hotkeys.get().fullscreen.as_deref(),
            Some("Ctrl+1")
        );
        assert_eq!(settings.light_presets.get()[0].targets[0].brightness, 0.5);
        assert_eq!(settings.monitor_presets.get(), []);
        assert!(!settings.light_states.get()[&lights::LightId::new("dxlight")].on);
        assert_eq!(settings.screen_sync.get().zones, 3);

        settings
            .light_states
            .update(|states| states.clear())
            .unwrap();

        let settings = Settings::open(&folder, Some(&old));
        assert!(settings.light_states.get().is_empty());
        assert_eq!(fs::read_to_string(old.join("lights.json")).unwrap(), lights);
    }
}
