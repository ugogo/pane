//! Reads and changes every monitor. Reading a control takes tens of
//! milliseconds, so the last values are remembered, and a brightness key can
//! step from them without a new read.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use super::{MonitorControl, MonitorFeature, MonitorInfo, MonitorPreset, MonitorPresetResult};
use crate::presets::clean_name;
use crate::{Error, ErrorCode, Result};

/// One plugged-in monitor. Its settings travel over a slow and flaky side
/// channel (DDC/CI), so any call can fail and be worth trying again.
pub trait Screen {
    fn name(&self) -> String;

    /// The value and maximum of a control, or `None` without an answer.
    fn read(&mut self, control: MonitorControl) -> Option<(u16, u16)>;

    fn write(&mut self, control: MonitorControl, value: u16) -> Result<()>;
}

pub trait MonitorDriver: Send + Sync {
    /// Always in the same order while nothing is plugged in or out.
    fn connected(&self) -> Vec<Box<dyn Screen>>;
}

/// The first reads often fail right after a monitor or the PC powers on.
/// Every monitor has a brightness, so that read gets the most tries: it tells
/// whether the monitor answers at all.
const FIRST_READ_TRIES: u8 = 4;

/// Once a monitor answered, a control that keeps failing doesn't exist.
const NEXT_READ_TRIES: u8 = 2;

const PAUSE_BETWEEN_TRIES: Duration = Duration::from_millis(60);

/// Some monitors never answer. Trying them again for every press of a brightness
/// key would make it slow.
const KEY_RETRIES_AFTER: Duration = Duration::from_secs(5);

pub struct Monitors {
    driver: Box<dyn MonitorDriver>,
    known: Mutex<Known>,
}

#[derive(Default)]
struct Known {
    monitors: Vec<MonitorInfo>,
    /// When the monitors that do not answer were last tried.
    tried: Option<Instant>,
}

impl Monitors {
    pub fn new(driver: Box<dyn MonitorDriver>) -> Self {
        Self {
            driver,
            known: Mutex::default(),
        }
    }

    /// Read every control of every monitor.
    pub fn scan(&self) -> Vec<MonitorInfo> {
        let mut known = self.known();
        known.read_all(&mut self.driver.connected());
        known.monitors.clone()
    }

    /// Set one control of one monitor. Values above its maximum are lowered.
    pub fn set(&self, id: &str, control: MonitorControl, value: u16) -> Result<()> {
        let index: usize = id.parse().map_err(|_| {
            let message = format!("invalid monitor id '{id}'");
            Error::new(ErrorCode::InvalidInput, message)
        })?;

        let not_found = || Error::new(ErrorCode::NotFound, format!("monitor {id} not found"));

        let mut known = self.known();
        let mut screens = self.driver.connected();

        // The number of a monitor changes when another one is plugged in or out.
        if !known.matches(&screens) {
            let message = "The monitors changed. Refresh to see them.";
            return Err(Error::new(ErrorCode::NotFound, message));
        }

        let monitor = known.monitors.get_mut(index).ok_or_else(not_found)?;
        let feature = monitor.feature(control);

        if !feature.supported {
            let message = format!("monitor {id} does not support this control");
            return Err(Error::new(ErrorCode::Unsupported, message));
        }

        let value = value.min(feature.max);
        let screen = screens.get_mut(index).ok_or_else(not_found)?;
        screen.write(control, value)?;
        feature.value = value;
        Ok(())
    }

    /// Move the brightness of every monitor by `delta`.
    pub fn step_brightness(&self, delta: i32) -> Vec<MonitorInfo> {
        self.change_all(KEY_RETRIES_AFTER, |control, feature| {
            (control == MonitorControl::Brightness).then(|| feature.stepped(delta))
        })
        .monitors
    }

    /// A preset with the values of the first monitor that answers. A control it
    /// does not have stays out: 0 would turn it down on another monitor.
    pub fn preset(&self, name: &str) -> Result<MonitorPreset> {
        let name = clean_name(name)?;
        let (known, _) = self.up_to_date(Duration::ZERO);

        let monitor = known
            .monitors
            .iter()
            .find(|monitor| monitor.ready)
            .ok_or_else(|| {
                let message = "No monitor answers, so there is nothing to save.";
                Error::new(ErrorCode::NotConnected, message)
            })?;

        Ok(MonitorPreset {
            name,
            brightness_pct: monitor.brightness.pct(),
            contrast_pct: monitor.contrast.pct(),
            red_gain_pct: monitor.red_gain.pct(),
            green_gain_pct: monitor.green_gain.pct(),
            blue_gain_pct: monitor.blue_gain.pct(),
        })
    }

    pub fn apply(&self, preset: &MonitorPreset) -> MonitorPresetResult {
        self.change_all(Duration::ZERO, |control, feature| {
            preset.pct(control).map(|pct| feature.from_pct(pct))
        })
    }

    /// Set each control to what `target` returns for it. A monitor that
    /// refuses keeps its value and does not stop the others.
    fn change_all(
        &self,
        retry_after: Duration,
        target: impl Fn(MonitorControl, &MonitorFeature) -> Option<u16>,
    ) -> MonitorPresetResult {
        let (mut known, mut screens) = self.up_to_date(retry_after);
        let mut refused = Vec::new();

        for (monitor, screen) in known.monitors.iter_mut().zip(&mut screens) {
            let mut accepted = true;

            for control in MonitorControl::ALL {
                let feature = monitor.feature(control);

                if !feature.supported {
                    continue;
                }

                if let Some(value) = target(control, feature) {
                    if screen.write(control, value).is_ok() {
                        feature.value = value;
                    } else {
                        accepted = false;
                    }
                }
            }

            if !accepted {
                refused.push(monitor.name.clone());
            }
        }

        MonitorPresetResult {
            monitors: known.monitors.clone(),
            refused,
        }
    }

    /// The last values, with a new read of what they miss: a monitor that was
    /// plugged in since, or one that did not answer when last tried, `retry_after`
    /// ago or earlier.
    fn up_to_date(&self, retry_after: Duration) -> (MutexGuard<'_, Known>, Vec<Box<dyn Screen>>) {
        let mut known = self.known();
        let mut screens = self.driver.connected();

        if !known.matches(&screens) {
            known.read_all(&mut screens);
        } else if known
            .tried
            .is_none_or(|tried| tried.elapsed() >= retry_after)
        {
            known.read_silent(&mut screens);
        }

        (known, screens)
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Known {
    fn matches(&self, screens: &[Box<dyn Screen>]) -> bool {
        self.monitors.len() == screens.len()
            && self
                .monitors
                .iter()
                .zip(screens)
                .all(|(monitor, screen)| monitor.name == screen.name())
    }

    fn read_all(&mut self, screens: &mut [Box<dyn Screen>]) {
        self.monitors = screens
            .iter_mut()
            .enumerate()
            .map(|(index, screen)| read_monitor(index, screen.as_mut()))
            .collect();

        self.tried = Some(Instant::now());
    }

    /// One quick try for each monitor that did not answer.
    fn read_silent(&mut self, screens: &mut [Box<dyn Screen>]) {
        let silent = self
            .monitors
            .iter_mut()
            .zip(screens)
            .enumerate()
            .filter(|(_, (monitor, _))| !monitor.ready);

        for (index, (monitor, screen)) in silent {
            if screen.read(MonitorControl::Brightness).is_some() {
                *monitor = read_monitor(index, screen.as_mut());
            }
        }

        self.tried = Some(Instant::now());
    }
}

fn read_monitor(index: usize, screen: &mut dyn Screen) -> MonitorInfo {
    let brightness = read_control(screen, MonitorControl::Brightness, FIRST_READ_TRIES);
    let ready = brightness.supported;
    let tries = if ready { NEXT_READ_TRIES } else { 1 };
    let mut read = |control| read_control(screen, control, tries);

    MonitorInfo {
        id: index.to_string(),
        ready,
        brightness,
        contrast: read(MonitorControl::Contrast),
        red_gain: read(MonitorControl::RedGain),
        green_gain: read(MonitorControl::GreenGain),
        blue_gain: read(MonitorControl::BlueGain),
        name: screen.name(),
    }
}

fn read_control(screen: &mut dyn Screen, control: MonitorControl, tries: u8) -> MonitorFeature {
    for attempt in 0..tries {
        if attempt > 0 {
            std::thread::sleep(PAUSE_BETWEEN_TRIES);
        }

        if let Some((value, max)) = screen.read(control) {
            return MonitorFeature {
                value,
                max,
                supported: true,
            };
        }
    }

    MonitorFeature {
        value: 0,
        max: 100,
        supported: false,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;
    use std::sync::Arc;

    use super::*;
    use crate::display::default_presets;

    #[derive(Default)]
    struct FakeMonitor {
        controls: HashMap<MonitorControl, (u16, u16)>,
        /// How many reads fail before the monitor answers.
        asleep_for: usize,
        reads: usize,
        refuses_writes: bool,
    }

    type Desk = Arc<Mutex<Vec<FakeMonitor>>>;

    struct FakeScreen(Desk, usize);

    impl Screen for FakeScreen {
        fn name(&self) -> String {
            format!("Monitor {}", self.1)
        }

        fn read(&mut self, control: MonitorControl) -> Option<(u16, u16)> {
            let monitor = &mut self.0.lock().unwrap()[self.1];
            monitor.reads += 1;

            if monitor.reads <= monitor.asleep_for {
                return None;
            }

            monitor.controls.get(&control).copied()
        }

        fn write(&mut self, control: MonitorControl, value: u16) -> Result<()> {
            let monitor = &mut self.0.lock().unwrap()[self.1];

            if monitor.refuses_writes {
                return Err("refused".into());
            }

            monitor.controls.get_mut(&control).unwrap().0 = value;
            Ok(())
        }
    }

    struct FakeDriver(Desk);

    impl MonitorDriver for FakeDriver {
        fn connected(&self) -> Vec<Box<dyn Screen>> {
            let count = self.0.lock().unwrap().len();

            (0..count)
                .map(|index| Box::new(FakeScreen(self.0.clone(), index)) as Box<dyn Screen>)
                .collect()
        }
    }

    fn monitor(controls: &[(MonitorControl, u16, u16)]) -> FakeMonitor {
        FakeMonitor {
            controls: controls
                .iter()
                .map(|&(control, value, max)| (control, (value, max)))
                .collect(),
            ..Default::default()
        }
    }

    fn desk(monitors: Vec<FakeMonitor>) -> (Monitors, Desk) {
        let desk = Arc::new(Mutex::new(monitors));
        (Monitors::new(Box::new(FakeDriver(desk.clone()))), desk)
    }

    fn value(desk: &Desk, index: usize, control: MonitorControl) -> u16 {
        desk.lock().unwrap()[index].controls[&control].0
    }

    #[test]
    fn a_scan_tells_a_missing_control_from_a_sleeping_monitor() {
        let (monitors, desk) = desk(vec![
            monitor(&[(MonitorControl::Brightness, 70, 100)]),
            monitor(&[]),
        ]);

        let [first, second] = &monitors.scan()[..] else {
            panic!("expected two monitors");
        };

        assert_eq!((first.id.as_str(), first.name.as_str()), ("0", "Monitor 0"));
        assert!(first.ready && first.brightness.supported);
        assert!(!first.contrast.supported);
        assert!(!second.ready);

        // Four tries for the brightness, then one for each other control.
        assert_eq!(desk.lock().unwrap()[1].reads, 8);
    }

    #[test]
    fn a_monitor_that_wakes_up_slowly_is_read() {
        let mut slow = monitor(&[(MonitorControl::Brightness, 70, 100)]);
        slow.asleep_for = 3;
        let (monitors, _) = desk(vec![slow]);

        assert_eq!(monitors.scan()[0].brightness.value, 70);
    }

    #[test]
    fn setting_a_control_stays_in_range_and_is_remembered() {
        let (monitors, desk) = desk(vec![monitor(&[(MonitorControl::Brightness, 70, 80)])]);
        monitors.scan();
        monitors.set("0", MonitorControl::Brightness, 200).unwrap();

        assert_eq!(value(&desk, 0, MonitorControl::Brightness), 80);
        assert_eq!(monitors.step_brightness(-10)[0].brightness.value, 70);
    }

    #[test]
    fn setting_tells_why_it_failed() {
        let mut stuck = monitor(&[(MonitorControl::Brightness, 70, 100)]);
        stuck.refuses_writes = true;
        let (monitors, desk) = desk(vec![stuck]);
        monitors.scan();

        let code = |id: &str, control| monitors.set(id, control, 1).unwrap_err().code;

        assert_eq!(
            code("x", MonitorControl::Brightness),
            ErrorCode::InvalidInput
        );
        assert_eq!(code("1", MonitorControl::Brightness), ErrorCode::NotFound);
        assert_eq!(code("0", MonitorControl::Contrast), ErrorCode::Unsupported);
        assert_eq!(code("0", MonitorControl::Brightness), ErrorCode::Failed);

        desk.lock().unwrap().clear();
        assert_eq!(code("0", MonitorControl::Brightness), ErrorCode::NotFound);
    }

    #[test]
    fn a_brightness_key_works_before_the_first_scan() {
        let (monitors, desk) = desk(vec![monitor(&[
            (MonitorControl::Brightness, 70, 100),
            (MonitorControl::Contrast, 50, 100),
        ])]);

        assert_eq!(monitors.step_brightness(10)[0].brightness.value, 80);
        assert_eq!(value(&desk, 0, MonitorControl::Brightness), 80);
        assert_eq!(value(&desk, 0, MonitorControl::Contrast), 50);
    }

    #[test]
    fn a_preset_reaches_every_monitor_that_accepts_it() {
        let controls = [
            (MonitorControl::Brightness, 70, 200),
            (MonitorControl::BlueGain, 100, 100),
        ];

        let mut stuck = monitor(&controls);
        stuck.refuses_writes = true;
        let (monitors, desk) = desk(vec![stuck, monitor(&controls)]);
        let after = monitors.apply(&default_presets()[1]);

        assert_eq!(after.refused, ["Monitor 0"]);
        assert_eq!(after.monitors[0].brightness.value, 70);
        assert_eq!(after.monitors[1].brightness.value, 60);
        assert_eq!(value(&desk, 1, MonitorControl::Brightness), 60);
        assert_eq!(value(&desk, 1, MonitorControl::BlueGain), 32);
    }

    #[test]
    fn a_preset_reaches_a_monitor_that_answers_late() {
        let mut late = monitor(&[(MonitorControl::Brightness, 70, 100)]);
        // Every try of the first scan fails.
        late.asleep_for = 8;
        let (monitors, desk) = desk(vec![
            monitor(&[(MonitorControl::Brightness, 70, 100)]),
            late,
        ]);

        assert!(!monitors.scan()[1].ready);

        // Not again right away: it would slow down each press of a key.
        assert!(!monitors.step_brightness(10)[1].ready);
        assert_eq!(desk.lock().unwrap()[1].reads, 8);

        // The user picked a preset, so it may take a moment.
        let after = monitors.apply(&default_presets()[1]).monitors;
        let expected = after[1].brightness.value;

        assert!(after[1].ready);
        assert_ne!(expected, 70);
        assert_eq!(value(&desk, 1, MonitorControl::Brightness), expected);
    }

    #[test]
    fn a_monitor_plugged_in_later_is_noticed() {
        let (monitors, desk) = desk(vec![monitor(&[(MonitorControl::Brightness, 70, 100)])]);
        monitors.scan();

        let new = monitor(&[(MonitorControl::Brightness, 30, 100)]);
        desk.lock().unwrap().push(new);

        // The page still shows the old list, so its numbers may be wrong.
        let error = monitors
            .set("0", MonitorControl::Brightness, 1)
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::NotFound);

        assert_eq!(monitors.step_brightness(10).len(), 2);
        assert_eq!(value(&desk, 1, MonitorControl::Brightness), 40);
        monitors.set("0", MonitorControl::Brightness, 1).unwrap();
    }

    #[test]
    fn a_saved_preset_leaves_missing_controls_alone() {
        let (monitors, desk) = desk(vec![
            monitor(&[]),
            monitor(&[(MonitorControl::Brightness, 100, 200)]),
            monitor(&[
                (MonitorControl::Brightness, 10, 100),
                (MonitorControl::Contrast, 60, 100),
            ]),
        ]);

        let preset = monitors.preset(" Film ").unwrap();
        assert_eq!(preset.name, "Film");
        assert_eq!(preset.brightness_pct, Some(50));
        assert_eq!(preset.contrast_pct, None);

        assert!(monitors.apply(&preset).refused.is_empty());
        assert_eq!(value(&desk, 2, MonitorControl::Brightness), 50);
        assert_eq!(value(&desk, 2, MonitorControl::Contrast), 60);
    }

    #[test]
    fn a_preset_needs_a_name_and_a_monitor_that_answers() {
        let code = |monitors: &Monitors, name| monitors.preset(name).unwrap_err().code;

        let (silent, _) = desk(vec![monitor(&[])]);
        assert_eq!(code(&silent, "Film"), ErrorCode::NotConnected);

        let (ready, _) = desk(vec![monitor(&[(MonitorControl::Brightness, 1, 100)])]);
        assert_eq!(code(&ready, " "), ErrorCode::InvalidInput);
    }
}
