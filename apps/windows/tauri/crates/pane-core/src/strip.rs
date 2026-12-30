//! The light strip behind the monitor. It shows one color, or follows the screen,
//! and goes dark while the PC sleeps. Everything that writes to it goes through
//! [`Strip`], so these never paint over each other.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use crate::lights::LightState;
use crate::screen_sync::{AmbientSettings, Color, Painter};
use crate::Result;

/// An open connection to the strip.
pub trait StripPort: Send {
    fn set_brightness(&mut self, brightness: f64) -> Result<()>;

    /// One color for each equal part, from left to right.
    fn set_colors(&mut self, colors: &[Color]) -> Result<()>;

    fn turn_off(&mut self) -> Result<()>;
}

pub type OpenPort = Box<dyn Fn() -> Result<Box<dyn StripPort>> + Send + Sync>;

pub struct Strip {
    open: OpenPort,
    wanted: Mutex<Wanted>,
}

/// What the strip shows once the PC is awake: its own color, unless it syncs.
struct Wanted {
    own: LightState,
    sync: Option<ScreenSync>,
    asleep: bool,
}

struct ScreenSync {
    port: Box<dyn StripPort>,
    painter: Painter,
}

impl Strip {
    pub fn new(open: OpenPort) -> Self {
        let mut own = LightState::default();
        own.turn_off();

        Self {
            open,
            wanted: Mutex::new(Wanted {
                own,
                sync: None,
                asleep: false,
            }),
        }
    }

    /// Give the strip its own color. The text says when that will show, if not now.
    pub fn show(&self, state: &LightState) -> Result<Option<String>> {
        let mut wanted = self.wanted();

        // Everything is shown again after the PC wakes up.
        if wanted.asleep {
            return Ok(None);
        }

        if wanted.sync.is_some() {
            wanted.own = state.clone();
            return Ok(Some("It shows this once screen sync stops.".into()));
        }

        write(&mut *(self.open)()?, state)?;
        wanted.own = state.clone();
        Ok(None)
    }

    pub fn is_syncing(&self) -> bool {
        self.wanted().sync.is_some()
    }

    /// From now on, the strip only shows what [`paint`](Self::paint) gives it.
    pub fn start_sync(&self) -> Result<()> {
        let mut wanted = self.wanted();

        if wanted.sync.is_none() {
            wanted.sync = Some(ScreenSync::new((self.open)()?));
        }

        Ok(())
    }

    /// Give the strip its own color back.
    pub fn stop_sync(&self) -> Result<()> {
        let mut wanted = self.wanted();

        match wanted.sync.take() {
            Some(mut sync) if !wanted.asleep => write(&mut *sync.port, &wanted.own),
            _ => Ok(()),
        }
    }

    /// Show the next step towards these colors of the screen, or towards the last
    /// ones. Sync stops when the strip does not answer.
    pub fn paint(
        &self,
        seen: Option<Vec<Color>>,
        elapsed: Duration,
        settings: &AmbientSettings,
    ) -> Result<()> {
        let mut wanted = self.wanted();

        if wanted.asleep {
            return Ok(());
        }

        let Some(sync) = &mut wanted.sync else {
            return Ok(());
        };

        let painted = sync.paint(seen, elapsed, settings);

        if painted.is_err() {
            wanted.sync = None;

            // It may only have missed one write. If it is gone, this fails too.
            if let Ok(mut port) = (self.open)() {
                let _ = write(&mut *port, &wanted.own);
            }
        }

        painted
    }

    /// Turn the strip off until [`wake`](Self::wake). It writes at once, because
    /// the PC does not wait for long.
    pub fn sleep(&self) -> Result<()> {
        let mut wanted = self.wanted();
        wanted.asleep = true;

        match &mut wanted.sync {
            Some(sync) => sync.port.turn_off(),
            None => (self.open)()?.turn_off(),
        }
    }

    /// Follow the screen again if the strip did before. Its own color comes back
    /// with those of the other lights.
    pub fn wake(&self) -> Result<()> {
        let mut wanted = self.wanted();
        wanted.asleep = false;

        // The strip lost its power, so the old connection no longer works.
        if wanted.sync.take().is_some() {
            wanted.sync = Some(ScreenSync::new((self.open)()?));
        }

        Ok(())
    }

    fn wanted(&self) -> MutexGuard<'_, Wanted> {
        self.wanted.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl ScreenSync {
    fn new(port: Box<dyn StripPort>) -> Self {
        Self {
            port,
            painter: Painter::default(),
        }
    }

    fn paint(
        &mut self,
        seen: Option<Vec<Color>>,
        elapsed: Duration,
        settings: &AmbientSettings,
    ) -> Result<()> {
        let change = self.painter.next(seen, elapsed, settings);

        if let Some(brightness) = change.brightness {
            self.port.set_brightness(brightness)?;
        }

        if let Some(colors) = change.colors {
            self.port.set_colors(&colors)?;
        }

        Ok(())
    }
}

fn write(port: &mut dyn StripPort, state: &LightState) -> Result<()> {
    if !state.on {
        return port.turn_off();
    }

    port.set_brightness(state.brightness)?;
    port.set_colors(&[(state.r, state.g, state.b)])
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;

    /// What a strip was told, and whether it is plugged in.
    #[derive(Default)]
    struct Fake {
        writes: Mutex<Vec<String>>,
        unplugged: Mutex<bool>,
    }

    struct FakePort(Arc<Fake>);

    impl Fake {
        fn write(&self, text: String) -> Result<()> {
            if *self.unplugged.lock().unwrap() {
                return Err("unplugged".into());
            }

            self.writes.lock().unwrap().push(text);
            Ok(())
        }

        fn new_writes(&self) -> Vec<String> {
            std::mem::take(&mut self.writes.lock().unwrap())
        }

        fn unplug(&self, unplugged: bool) {
            *self.unplugged.lock().unwrap() = unplugged;
        }
    }

    impl StripPort for FakePort {
        fn set_brightness(&mut self, brightness: f64) -> Result<()> {
            self.0.write(format!("brightness {brightness}"))
        }

        fn set_colors(&mut self, colors: &[Color]) -> Result<()> {
            self.0.write(format!("colors {colors:?}"))
        }

        fn turn_off(&mut self) -> Result<()> {
            self.0.write("off".into())
        }
    }

    fn strip() -> (Strip, Arc<Fake>) {
        let fake = Arc::new(Fake::default());

        let open = {
            let fake = fake.clone();

            move || {
                if *fake.unplugged.lock().unwrap() {
                    return Err("unplugged".into());
                }

                Ok(Box::new(FakePort(fake.clone())) as Box<dyn StripPort>)
            }
        };

        (Strip::new(Box::new(open)), fake)
    }

    fn color(r: u8, g: u8, b: u8) -> LightState {
        LightState {
            r,
            g,
            b,
            brightness: 0.5,
            on: true,
        }
    }

    const OWN: [&str; 2] = ["brightness 0.5", "colors [(1, 2, 3)]"];
    const SCREEN: [&str; 2] = ["brightness 0.6", "colors [(255, 0, 0)]"];

    /// A red screen.
    fn paint(strip: &Strip) -> Result<()> {
        let settings = AmbientSettings::default();
        strip.paint(
            Some(vec![(255, 0, 0)]),
            Duration::from_millis(33),
            &settings,
        )
    }

    #[test]
    fn a_color_picked_during_sync_shows_when_sync_stops() {
        let (strip, fake) = strip();
        strip.start_sync().unwrap();
        paint(&strip).unwrap();
        assert_eq!(fake.new_writes(), SCREEN);

        assert!(strip.show(&color(1, 2, 3)).unwrap().is_some());
        assert!(fake.new_writes().is_empty());

        strip.stop_sync().unwrap();
        assert_eq!(fake.new_writes(), OWN);

        // A last frame of the loop comes too late.
        paint(&strip).unwrap();
        assert!(fake.new_writes().is_empty());
    }

    #[test]
    fn a_strip_without_its_own_color_goes_off_after_sync() {
        let (strip, fake) = strip();
        strip.start_sync().unwrap();
        strip.stop_sync().unwrap();

        assert_eq!(fake.new_writes(), ["off"]);
    }

    #[test]
    fn sync_does_not_start_without_a_strip() {
        let (strip, fake) = strip();
        fake.unplug(true);

        assert!(strip.start_sync().is_err());
        assert!(!strip.is_syncing());
    }

    #[test]
    fn sync_stops_when_the_strip_is_unplugged() {
        let (strip, fake) = strip();
        strip.start_sync().unwrap();
        fake.unplug(true);

        assert!(paint(&strip).is_err());
        assert!(!strip.is_syncing());
    }

    #[test]
    fn a_sleeping_strip_stays_dark() {
        let (strip, fake) = strip();
        strip.show(&color(1, 2, 3)).unwrap();
        strip.start_sync().unwrap();
        fake.new_writes();

        strip.sleep().unwrap();
        paint(&strip).unwrap();
        strip.show(&color(9, 9, 9)).unwrap();
        assert_eq!(fake.new_writes(), ["off"]);

        // The own color is still the one from before.
        strip.stop_sync().unwrap();
        strip.wake().unwrap();
        assert!(fake.new_writes().is_empty());
        assert!(!strip.is_syncing());
        strip.start_sync().unwrap();
        strip.stop_sync().unwrap();
        assert_eq!(fake.new_writes(), OWN);
    }

    #[test]
    fn sync_goes_on_after_sleep_however_often_the_pc_slept() {
        let (strip, fake) = strip();
        strip.start_sync().unwrap();
        paint(&strip).unwrap();
        strip.sleep().unwrap();
        strip.sleep().unwrap();
        fake.new_writes();

        strip.wake().unwrap();
        strip.show(&color(1, 2, 3)).unwrap();
        paint(&strip).unwrap();

        // The same screen as before, but the strip forgot it.
        assert_eq!(fake.new_writes(), SCREEN);
    }

    #[test]
    fn a_strip_that_does_not_come_back_no_longer_syncs() {
        let (strip, fake) = strip();
        strip.start_sync().unwrap();
        strip.sleep().unwrap();
        fake.unplug(true);

        assert!(strip.wake().is_err());
        assert!(!strip.is_syncing());
    }
}
