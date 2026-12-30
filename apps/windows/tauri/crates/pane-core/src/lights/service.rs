use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use serde::Serialize;

use super::{LightId, LightPreset, LightPresetTarget, LightState, LightStates};
use crate::presets::clean_name;
use crate::store::StoredValue;
use crate::{Error, ErrorCode, Result};

/// One kind of light. To support a new kind, implement this and add it to the
/// list in the app's `services/lights.rs`.
///
/// Calls block until the device has answered.
pub trait LightDriver: Send + Sync {
    /// The driver part of a [`LightId`]. It is saved in files: never change it.
    fn key(&self) -> &'static str;

    /// What to call these lights when they cannot be listed.
    fn name(&self) -> &'static str;

    /// The lights that are plugged in now.
    fn connected(&self) -> Result<Vec<Light>>;

    /// Make the light look like `state`. The text says what did not work when
    /// the light only partly followed.
    fn show(&self, id: &LightId, state: &LightState) -> Result<Option<String>>;

    /// Whether the light still glows at brightness 0. If not, that means off.
    fn glows_at_zero(&self) -> bool {
        false
    }
}

/// A light that is plugged in.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Light {
    pub id: LightId,
    pub name: String,
    pub description: String,
    /// Why Pane can see this light but not control it.
    pub disabled_reason: Option<String>,
    /// The last state Pane gave it.
    pub state: Option<LightState>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LightScan {
    pub lights: Vec<Light>,
    /// One text per driver that could not list its lights.
    pub problems: Vec<String>,
}

/// What happened to each light when several were changed.
pub type Outcomes<T = ()> = Vec<(LightId, Result<T>)>;

/// What a light looks like after a change.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LightChange {
    pub state: LightState,
    /// What did not work, when the light only partly followed.
    pub warning: Option<String>,
}

/// Every light Pane can control, and the state it last gave each one.
pub struct Lights<'a> {
    drivers: Vec<Box<dyn LightDriver>>,
    states: &'a StoredValue<LightStates>,
    /// Of every light that was connected since Pane started.
    names: Mutex<BTreeMap<LightId, String>>,
}

impl<'a> Lights<'a> {
    pub fn new(drivers: Vec<Box<dyn LightDriver>>, states: &'a StoredValue<LightStates>) -> Self {
        Self {
            drivers,
            states,
            names: Mutex::default(),
        }
    }

    pub fn scan(&self) -> LightScan {
        let states = self.states.get();
        let mut lights = Vec::new();
        let mut problems = Vec::new();

        for driver in &self.drivers {
            match self.connected(driver.as_ref()) {
                Ok(found) => lights.extend(found.into_iter().map(|light| Light {
                    state: states.get(&light.id).cloned(),
                    ..light
                })),
                Err(e) => problems.push(format!("{} unavailable: {e}", driver.name())),
            }
        }

        LightScan { lights, problems }
    }

    fn connected(&self, driver: &dyn LightDriver) -> Result<Vec<Light>> {
        let lights = driver.connected()?;

        self.names.lock().unwrap().extend(
            lights
                .iter()
                .map(|light| (light.id.clone(), light.name.clone())),
        );

        Ok(lights)
    }

    /// What to call a light in a message, also when it is not connected.
    pub fn name(&self, id: &LightId) -> String {
        if let Some(name) = self.names.lock().unwrap().get(id) {
            return name.clone();
        }

        self.driver(id)
            .map_or_else(|_| id.to_string(), |driver| driver.name().into())
    }

    /// Give a light a color and remember it.
    pub fn set(
        &self,
        id: &LightId,
        (r, g, b): (u8, u8, u8),
        brightness: f64,
    ) -> Result<LightChange> {
        let driver = self.driver(id)?;
        let brightness = brightness.clamp(0.0, 1.0);

        if brightness <= f64::EPSILON && !driver.glows_at_zero() {
            return self.turn_off(id);
        }

        let state = LightState {
            r,
            g,
            b,
            brightness,
            on: true,
        };

        self.change(driver, id, state)
    }

    /// Turn a light off, but remember its color for the next time.
    pub fn turn_off(&self, id: &LightId) -> Result<LightChange> {
        let mut state = self.states.get().remove(id).unwrap_or_default();
        state.turn_off();

        self.change(self.driver(id)?, id, state)
    }

    fn change(
        &self,
        driver: &dyn LightDriver,
        id: &LightId,
        state: LightState,
    ) -> Result<LightChange> {
        let warning = driver.show(id, &state)?;
        self.remember(id, state.clone());
        Ok(LightChange { state, warning })
    }

    /// Give every light the state it last had.
    pub fn restore_all(&self) -> Outcomes {
        self.restore_where(|_| true)
    }

    /// The same for a few lights, such as those that failed before.
    pub fn restore(&self, ids: &[LightId]) -> Outcomes {
        self.restore_where(|id| ids.contains(id))
    }

    fn restore_where(&self, is_wanted: impl Fn(&LightId) -> bool) -> Outcomes {
        self.states
            .get()
            .into_iter()
            .filter(|(id, _)| is_wanted(id))
            .map(|(id, state)| {
                let outcome = self.show(&id, &state);
                (id, outcome)
            })
            .collect()
    }

    /// Turn off every light, until the user turns it on again.
    pub fn turn_all_off(&self) -> Outcomes<LightState> {
        self.scan()
            .lights
            .into_iter()
            .filter(|light| light.disabled_reason.is_none())
            .map(|light| {
                let outcome = self.turn_off(&light.id).map(|change| change.state);
                (light.id, outcome)
            })
            .collect()
    }

    /// Turn off every light without forgetting its state, so that
    /// [`restore_all`](Self::restore_all) can bring it back.
    pub fn turn_all_off_until_restored(&self) -> Outcomes {
        let mut ids: BTreeSet<LightId> = self.states.get().into_keys().collect();
        let mut outcomes = Vec::new();

        for driver in &self.drivers {
            match driver.connected() {
                Ok(lights) => ids.extend(lights.into_iter().map(|light| light.id)),
                Err(e) => outcomes.push((LightId::with_device(driver.key(), "scan"), Err(e))),
            }
        }

        let mut off = LightState::default();
        off.turn_off();

        outcomes.extend(ids.into_iter().map(|id| {
            let outcome = self.show(&id, &off);
            (id, outcome)
        }));

        outcomes
    }

    /// A preset with the state of every connected light. One that Pane never set,
    /// or cannot control, stays out: Pane does not know what it looks like.
    pub fn preset(&self, name: &str) -> Result<LightPreset> {
        let name = clean_name(name)?;

        let targets: Vec<_> = self
            .scan()
            .lights
            .into_iter()
            .filter(|light| light.disabled_reason.is_none())
            .filter_map(|light| Some(LightPresetTarget::new(light.id, light.state?)))
            .collect();

        if targets.is_empty() {
            return Err(Error::new(
                ErrorCode::InvalidInput,
                "Change a light first, so that there is something to save.",
            ));
        }

        Ok(LightPreset { name, targets })
    }

    pub fn apply(&self, preset: &LightPreset) -> Outcomes<LightChange> {
        preset
            .targets
            .iter()
            .map(|target| (target.key.clone(), self.apply_target(target)))
            .collect()
    }

    fn apply_target(&self, target: &LightPresetTarget) -> Result<LightChange> {
        let id = &target.key;

        let connected = self
            .connected(self.driver(id)?)?
            .iter()
            .any(|light| light.id == *id);

        if !connected {
            return Err(Error::new(ErrorCode::NotConnected, "not connected"));
        }

        if target.on {
            self.set(id, (target.r, target.g, target.b), target.brightness)
        } else {
            self.turn_off(id)
        }
    }

    fn show(&self, id: &LightId, state: &LightState) -> Result<()> {
        self.driver(id)?.show(id, state).map(drop)
    }

    fn driver(&self, id: &LightId) -> Result<&dyn LightDriver> {
        self.drivers
            .iter()
            .find(|driver| driver.key() == id.driver())
            .map(Box::as_ref)
            .ok_or_else(|| Error::new(ErrorCode::NotFound, format!("unknown light '{id}'")))
    }

    fn remember(&self, id: &LightId, state: LightState) {
        self.states.update_even_if_unsaved(|states| {
            states.insert(id.clone(), state);
        });
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::store::tests::temp_folder;

    type Shown = Arc<Mutex<Vec<(String, LightState)>>>;

    /// Notes every state it is asked to show.
    struct Fake {
        key: &'static str,
        connected: Result<Vec<&'static str>>,
        broken: bool,
        glows_at_zero: bool,
        shown: Shown,
    }

    impl LightDriver for Fake {
        fn key(&self) -> &'static str {
            self.key
        }

        fn name(&self) -> &'static str {
            "Fake lights"
        }

        fn connected(&self) -> Result<Vec<Light>> {
            let devices = self.connected.clone()?;

            Ok(devices
                .into_iter()
                .map(|device| Light {
                    id: id(device),
                    name: device.into(),
                    description: String::new(),
                    disabled_reason: None,
                    state: None,
                })
                .collect())
        }

        fn show(&self, id: &LightId, state: &LightState) -> Result<Option<String>> {
            if self.broken {
                return Err("broken".into());
            }

            self.shown
                .lock()
                .unwrap()
                .push((id.to_string(), state.clone()));
            Ok(None)
        }

        fn glows_at_zero(&self) -> bool {
            self.glows_at_zero
        }
    }

    fn fake(key: &'static str, connected: &[&'static str]) -> Fake {
        Fake {
            key,
            connected: Ok(connected.to_vec()),
            broken: false,
            glows_at_zero: false,
            shown: Shown::default(),
        }
    }

    fn id(text: &str) -> LightId {
        serde_json::from_value(text.into()).unwrap()
    }

    fn no_states() -> StoredValue<LightStates> {
        StoredValue::open(temp_folder().join("lights.json"))
    }

    fn lights(drivers: Vec<Fake>, states: &StoredValue<LightStates>) -> Lights<'_> {
        let drivers = drivers
            .into_iter()
            .map(|driver| Box::new(driver) as Box<dyn LightDriver>)
            .collect();

        Lights::new(drivers, states)
    }

    fn on(r: u8, g: u8, b: u8, brightness: f64) -> LightState {
        LightState {
            r,
            g,
            b,
            brightness,
            on: true,
        }
    }

    fn off(r: u8, g: u8, b: u8) -> LightState {
        LightState {
            on: false,
            ..on(r, g, b, 0.0)
        }
    }

    fn target(key: &str, on: bool) -> LightPresetTarget {
        LightPresetTarget {
            key: id(key),
            r: 1,
            g: 2,
            b: 3,
            brightness: 0.5,
            on,
        }
    }

    #[test]
    fn a_set_light_is_shown_and_remembered() {
        let states = no_states();
        let driver = fake("usb", &["usb:a"]);
        let shown = driver.shown.clone();
        let lights = lights(vec![fake("msi", &[]), driver], &states);

        lights.set(&id("usb:a"), (1, 2, 3), 7.0).unwrap();

        assert_eq!(*shown.lock().unwrap(), [("usb:a".into(), on(1, 2, 3, 1.0))]);
        assert_eq!(states.get()[&id("usb:a")], on(1, 2, 3, 1.0));
        assert_eq!(lights.scan().lights[0].state, Some(on(1, 2, 3, 1.0)));
    }

    #[test]
    fn a_light_that_fails_keeps_its_old_state() {
        let states = no_states();
        let mut driver = fake("msi", &["msi"]);
        driver.broken = true;
        let lights = lights(vec![driver], &states);

        assert!(lights.set(&id("msi"), (1, 2, 3), 1.0).is_err());
        assert!(lights.turn_off(&id("msi")).is_err());
        assert!(states.get().is_empty());
    }

    #[test]
    fn turning_off_remembers_the_color() {
        let states = no_states();
        let lights = lights(vec![fake("msi", &["msi"])], &states);

        lights.set(&id("msi"), (1, 2, 3), 0.5).unwrap();
        lights.turn_off(&id("msi")).unwrap();

        assert_eq!(states.get()[&id("msi")], off(1, 2, 3));
    }

    #[test]
    fn all_lights_can_be_turned_off_for_good() {
        let states = no_states();
        let mut broken = fake("msi", &["msi"]);
        broken.broken = true;
        let lights = lights(vec![fake("usb", &["usb:a", "usb:b"]), broken], &states);
        lights.set(&id("usb:a"), (1, 2, 3), 0.5).unwrap();

        let outcomes = lights.turn_all_off();

        let failed = |(_, outcome): &(LightId, Result<LightState>)| outcome.is_err();
        assert_eq!(
            outcomes.iter().map(failed).collect::<Vec<_>>(),
            [false, false, true]
        );
        assert_eq!(states.get()[&id("usb:a")], off(1, 2, 3));
    }

    #[test]
    fn brightness_zero_means_off_unless_the_light_still_glows() {
        let states = no_states();
        let mut strip = fake("strip", &["strip"]);
        strip.glows_at_zero = true;
        let lights = lights(vec![fake("msi", &["msi"]), strip], &states);

        for light in ["msi", "strip"] {
            lights.set(&id(light), (1, 2, 3), 0.5).unwrap();
            let change = lights.set(&id(light), (4, 5, 6), 0.0).unwrap();
            assert_eq!(change.state, states.get()[&id(light)]);
        }

        assert_eq!(states.get()[&id("msi")], off(1, 2, 3));
        assert_eq!(states.get()[&id("strip")], on(4, 5, 6, 0.0));
    }

    #[test]
    fn sleep_turns_every_light_off_and_waking_brings_them_back() {
        let states = no_states();
        let driver = fake("usb", &["usb:a", "usb:new"]);
        let shown = driver.shown.clone();
        let mut missing = fake("msi", &[]);
        missing.connected = Err("no HID".into());
        let lights = lights(vec![driver, missing], &states);

        lights.set(&id("usb:a"), (1, 2, 3), 0.5).unwrap();
        lights.set(&id("usb:gone"), (4, 5, 6), 0.5).unwrap();
        shown.lock().unwrap().clear();

        let outcomes = lights.turn_all_off_until_restored();

        assert_eq!(outcomes[0], (id("msi:scan"), Err("no HID".into())));
        let turned_off: Vec<_> = shown.lock().unwrap().drain(..).collect();
        let names: Vec<_> = turned_off.iter().map(|(id, _)| id.as_str()).collect();
        assert_eq!(names, ["usb:a", "usb:gone", "usb:new"]);
        assert!(turned_off.iter().all(|(_, state)| !state.on));

        assert_eq!(lights.restore_all().len(), 2);
        let mut restored = shown.lock().unwrap().clone();
        restored.sort_by(|a, b| a.0.cmp(&b.0));
        assert_eq!(
            restored,
            [
                ("usb:a".into(), on(1, 2, 3, 0.5)),
                ("usb:gone".into(), on(4, 5, 6, 0.5))
            ]
        );
    }

    #[test]
    fn a_saved_preset_holds_the_lights_that_pane_set() {
        let states = no_states();
        let mut strip = fake("strip", &["strip"]);
        strip.glows_at_zero = true;
        let lights = lights(vec![fake("usb", &["usb:a", "usb:new"]), strip], &states);

        assert!(lights.preset("Film").is_err(), "nothing was set yet");

        lights.set(&id("usb:a"), (1, 2, 3), 0.5).unwrap();
        lights.set(&id("usb:gone"), (1, 2, 3), 0.5).unwrap();
        lights.set(&id("strip"), (4, 5, 6), 0.0).unwrap();
        assert!(lights.preset(" ").is_err());

        let preset = lights.preset(" Film ").unwrap();
        let ids: Vec<_> = preset.targets.iter().map(|t| t.key.clone()).collect();
        assert_eq!(
            (preset.name.as_str(), ids),
            ("Film", vec![id("usb:a"), id("strip")])
        );

        // The strip glows at brightness 0, and still does after the preset.
        lights.turn_off(&id("strip")).unwrap();
        let outcomes = lights.apply(&preset);

        let change = LightChange {
            state: on(4, 5, 6, 0.0),
            warning: None,
        };

        assert_eq!(outcomes[1], (id("strip"), Ok(change)));
    }

    #[test]
    fn only_the_lights_that_failed_are_restored_again() {
        let states = no_states();
        let driver = fake("usb", &["usb:a", "usb:b"]);
        let shown = driver.shown.clone();
        let lights = lights(vec![driver], &states);
        lights.set(&id("usb:a"), (1, 1, 1), 0.5).unwrap();
        lights.set(&id("usb:b"), (2, 2, 2), 0.5).unwrap();
        shown.lock().unwrap().clear();

        let outcomes = lights.restore(&[id("usb:b"), id("usb:unknown")]);

        assert_eq!(outcomes, [(id("usb:b"), Ok(()))]);
        assert_eq!(*shown.lock().unwrap(), [("usb:b".into(), on(2, 2, 2, 0.5))]);
    }

    #[test]
    fn a_preset_reports_each_light() {
        let states = no_states();
        let lights = lights(
            vec![fake("msi", &["msi"]), fake("usb", &["usb:a"])],
            &states,
        );

        let preset = LightPreset {
            name: "Film".into(),
            targets: vec![
                target("msi", true),
                target("usb:a", false),
                target("usb:gone", true),
                target("removed", true),
            ],
        };

        let codes: Vec<_> = lights
            .apply(&preset)
            .into_iter()
            .map(|(_, outcome)| outcome.err().map(|e| e.code))
            .collect();

        assert_eq!(
            codes,
            [
                None,
                None,
                Some(ErrorCode::NotConnected),
                Some(ErrorCode::NotFound)
            ]
        );
        assert_eq!(states.get()[&id("msi")], on(1, 2, 3, 0.5));
        assert!(!states.get()[&id("usb:a")].on);
    }

    #[test]
    fn a_failed_scan_does_not_hide_the_other_lights() {
        let states = no_states();
        let mut broken = fake("usb", &[]);
        broken.connected = Err("no HID".into());

        let scan = lights(vec![broken, fake("msi", &["msi"])], &states).scan();

        assert_eq!(scan.lights.len(), 1);
        assert_eq!(scan.problems, ["Fake lights unavailable: no HID"]);
    }
}
