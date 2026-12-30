//! Which wake-up brings the lights back. Windows reports each one twice, and the PC
//! can fall asleep again before the lights are ready.

#[derive(Debug)]
pub struct SleepCycle {
    phase: Phase,
    /// How often the PC slept.
    sleeps: u64,
}

#[derive(Debug, PartialEq)]
enum Phase {
    Awake,
    Asleep,
    Waking,
}

/// For the one who brings the lights back, a bit later.
#[derive(Debug, PartialEq)]
pub struct WakeUp(u64);

impl Default for SleepCycle {
    fn default() -> Self {
        Self::new()
    }
}

impl SleepCycle {
    pub const fn new() -> Self {
        Self {
            phase: Phase::Awake,
            sleeps: 0,
        }
    }

    pub fn sleep(&mut self) {
        self.phase = Phase::Asleep;
        self.sleeps += 1;
    }

    /// `None` when this wake-up was already reported.
    pub fn wake(&mut self) -> Option<WakeUp> {
        if self.phase != Phase::Asleep {
            return None;
        }

        self.phase = Phase::Waking;
        Some(WakeUp(self.sleeps))
    }

    /// Whether to bring the lights back now: not when the PC slept again.
    pub fn is_current(&mut self, WakeUp(sleep): WakeUp) -> bool {
        let is_current = self.phase == Phase::Waking && self.sleeps == sleep;

        if is_current {
            self.phase = Phase::Awake;
        }

        is_current
    }

    /// Which stretch of being awake this is, or `None` while the PC sleeps or the
    /// lights are not ready yet.
    pub fn awake(&self) -> Option<u64> {
        (self.phase == Phase::Awake).then_some(self.sleeps)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wake_up_that_is_reported_twice_counts_once() {
        let mut cycle = SleepCycle::new();
        cycle.sleep();

        let wake_up = cycle.wake().unwrap();
        assert_eq!(cycle.wake(), None);
        assert!(cycle.is_current(wake_up));
        assert_eq!(cycle.wake(), None);
    }

    #[test]
    fn a_wake_up_ends_when_the_pc_sleeps_again() {
        let mut cycle = SleepCycle::new();
        cycle.sleep();
        let first = cycle.wake().unwrap();

        cycle.sleep();
        let second = cycle.wake().unwrap();

        assert!(!cycle.is_current(first));
        assert!(cycle.is_current(second));
    }

    #[test]
    fn each_stretch_of_being_awake_is_another_one() {
        let mut cycle = SleepCycle::new();
        let at_start = cycle.awake();
        assert!(at_start.is_some());

        cycle.sleep();
        assert_eq!(cycle.awake(), None);

        let wake_up = cycle.wake().unwrap();
        assert_eq!(cycle.awake(), None);

        assert!(cycle.is_current(wake_up));
        assert!(cycle.awake().is_some());
        assert_ne!(cycle.awake(), at_start);
    }
}
