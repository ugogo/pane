//! The popup that offers accents while a letter is held.
//!
//! [`LongPress`] hears of every key in Windows and decides what happens. The
//! first press of a letter types it at once, so quick typing is never delayed;
//! an accent takes its place later.

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    pub enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { enabled: true }
    }
}

const HOLD: Duration = Duration::from_millis(500);

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Key {
    /// In upper case, whatever it types.
    Letter(char),
    Digit(u8),
    Enter,
    Escape,
    Left,
    Right,
    Other(u32),
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Modifiers {
    /// Letters are upper case, because of Shift or Caps Lock.
    pub upper_case: bool,
    /// Ctrl, Alt or the Windows key is down, so the key does not type a letter.
    pub command: bool,
}

/// What to do about the popup.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Effect {
    Highlight(usize),
    Close,
    /// Close the popup, and put this in the place of the letter.
    Replace(char),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Answer {
    /// Whether the app that has the focus gets this press.
    pub pass: bool,
    pub effect: Option<Effect>,
}

impl Answer {
    const BLOCK: Self = Self {
        pass: false,
        effect: None,
    };

    fn pass(effect: Option<Effect>) -> Self {
        Self { pass: true, effect }
    }

    fn block(effect: Effect) -> Self {
        Self {
            pass: false,
            effect: Some(effect),
        }
    }
}

#[derive(Debug)]
enum Phase {
    Idle,
    Held {
        key: Key,
        accents: &'static [char],
        since: Instant,
    },
    Open {
        key: Key,
        is_down: bool,
        accents: &'static [char],
        selected: usize,
    },
}

/// Releases always reach the app: a press it got without its release would leave
/// the key stuck.
#[derive(Debug)]
pub struct LongPress {
    phase: Phase,
    /// The letter of a popup that closed, while it is still down. Windows goes on
    /// repeating it.
    spent: Option<Key>,
}

impl Default for LongPress {
    fn default() -> Self {
        Self::new()
    }
}

impl LongPress {
    pub const fn new() -> Self {
        Self {
            phase: Phase::Idle,
            spent: None,
        }
    }

    /// Windows repeats this while a key is down. `is_text_field` is only asked
    /// for a letter that has accents.
    pub fn press(
        &mut self,
        key: Key,
        modifiers: Modifiers,
        now: Instant,
        is_text_field: impl FnOnce() -> bool,
    ) -> Answer {
        if self.spent == Some(key) {
            return Answer::BLOCK;
        }

        if !modifiers.command {
            match &mut self.phase {
                Phase::Held { key: held, .. } if *held == key => return Answer::BLOCK,
                Phase::Open {
                    key: held,
                    is_down: true,
                    ..
                } if *held == key => return Answer::BLOCK,
                Phase::Open {
                    accents, selected, ..
                } => match key {
                    Key::Left | Key::Right => {
                        *selected = match key {
                            Key::Left => selected.saturating_sub(1),
                            _ => (*selected + 1).min(accents.len() - 1),
                        };

                        return Answer::block(Effect::Highlight(*selected));
                    }
                    Key::Enter => {
                        let accent = accents[*selected];
                        self.close();
                        return Answer::block(Effect::Replace(accent));
                    }
                    Key::Digit(digit @ 1..) => {
                        let Some(&accent) = accents.get(usize::from(digit) - 1) else {
                            return Answer::BLOCK;
                        };

                        self.close();
                        return Answer::block(Effect::Replace(accent));
                    }
                    Key::Escape => {
                        self.close();
                        return Answer::block(Effect::Close);
                    }
                    _ => {}
                },
                _ => {}
            }
        }

        // The letter is no longer the last thing typed, so nothing may replace it.
        let closed = self.close().then_some(Effect::Close);

        if let Some(accents) = accents_of(key, modifiers) {
            if is_text_field() {
                self.phase = Phase::Held {
                    key,
                    accents,
                    since: now,
                };
            }
        }

        Answer::pass(closed)
    }

    pub fn release(&mut self, released: Key) {
        if self.spent == Some(released) {
            self.spent = None;
        }

        match &mut self.phase {
            Phase::Held { key, .. } if *key == released => self.phase = Phase::Idle,
            Phase::Open { key, is_down, .. } if *key == released => *is_down = false,
            _ => {}
        }
    }

    /// The letter that may open the popup, if one is held.
    pub fn held(&self) -> Option<char> {
        match self.phase {
            Phase::Held {
                key: Key::Letter(letter),
                ..
            } => Some(letter),
            _ => None,
        }
    }

    /// How long until the held letter opens the popup, if one is held.
    pub fn opens_in(&self, now: Instant) -> Option<Duration> {
        match self.phase {
            Phase::Held { since, .. } => Some((since + HOLD).saturating_duration_since(now)),
            _ => None,
        }
    }

    /// The accents to show, once, when a letter was held for long enough.
    pub fn open(&mut self, now: Instant) -> Option<&'static [char]> {
        let Phase::Held { key, accents, .. } = self.phase else {
            return None;
        };

        if self.opens_in(now) != Some(Duration::ZERO) {
            return None;
        }

        self.phase = Phase::Open {
            key,
            is_down: true,
            accents,
            selected: 0,
        };
        Some(accents)
    }

    /// The highlighted accent, while the popup is open.
    pub fn selected(&self) -> Option<usize> {
        match self.phase {
            Phase::Open { selected, .. } => Some(selected),
            _ => None,
        }
    }

    /// Forget the held letter. Returns whether the popup was open.
    pub fn close(&mut self) -> bool {
        let phase = std::mem::replace(&mut self.phase, Phase::Idle);

        let Phase::Open { key, is_down, .. } = phase else {
            return false;
        };

        if is_down {
            self.spent = Some(key);
        }

        true
    }
}

fn accents_of(key: Key, modifiers: Modifiers) -> Option<&'static [char]> {
    let Key::Letter(letter) = key else {
        return None;
    };

    if modifiers.command {
        return None;
    }

    Some(match (letter, modifiers.upper_case) {
        ('A', false) => &['à', 'â', 'ä', 'æ', 'ã', 'å', 'ā'],
        ('A', true) => &['À', 'Â', 'Ä', 'Æ', 'Ã', 'Å', 'Ā'],
        ('C', false) => &['ç', 'ć', 'č'],
        ('C', true) => &['Ç', 'Ć', 'Č'],
        ('E', false) => &['é', 'è', 'ê', 'ë', 'ě', 'ē', 'ė'],
        ('E', true) => &['É', 'È', 'Ê', 'Ë', 'Ě', 'Ē', 'Ė'],
        ('I', false) => &['î', 'ï', 'í', 'ì', 'ī'],
        ('I', true) => &['Î', 'Ï', 'Í', 'Ì', 'Ī'],
        ('N', false) => &['ñ', 'ń'],
        ('N', true) => &['Ñ', 'Ń'],
        ('O', false) => &['ô', 'ö', 'ò', 'ó', 'œ', 'ø', 'õ', 'ō'],
        ('O', true) => &['Ô', 'Ö', 'Ò', 'Ó', 'Œ', 'Ø', 'Õ', 'Ō'],
        ('U', false) => &['ù', 'û', 'ü', 'ú', 'ū'],
        ('U', true) => &['Ù', 'Û', 'Ü', 'Ú', 'Ū'],
        ('Y', false) => &['ÿ', 'ý'],
        ('Y', true) => &['Ÿ', 'Ý'],
        ('S', false) => &['ß', 'š', 'ś'],
        ('S', true) => &['ẞ', 'Š', 'Ś'],
        ('Z', false) => &['ž', 'ź', 'ż'],
        ('Z', true) => &['Ž', 'Ź', 'Ż'],
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const E: Key = Key::Letter('E');
    const S: Key = Key::Letter('S');
    const LOWER: Modifiers = Modifiers {
        upper_case: false,
        command: false,
    };
    const UPPER: Modifiers = Modifiers {
        upper_case: true,
        command: false,
    };
    const CTRL: Modifiers = Modifiers {
        upper_case: false,
        command: true,
    };
    const SHIFT_KEY: Key = Key::Other(0xA0);

    const PASS: Answer = Answer {
        pass: true,
        effect: None,
    };

    /// Someone at a keyboard, in a text field.
    struct Typist {
        long_press: LongPress,
        now: Instant,
    }

    impl Typist {
        fn new() -> Self {
            Self {
                long_press: LongPress::new(),
                now: Instant::now(),
            }
        }

        fn press(&mut self, key: Key, modifiers: Modifiers) -> Answer {
            self.long_press.press(key, modifiers, self.now, || true)
        }

        fn release(&mut self, key: Key) {
            self.long_press.release(key);
        }

        fn wait(&mut self, millis: u64) -> Option<&'static [char]> {
            self.now += Duration::from_millis(millis);
            self.long_press.open(self.now)
        }

        /// Opens the popup, with the letter still down.
        fn hold(key: Key, modifiers: Modifiers) -> Self {
            let mut typist = Self::new();
            assert_eq!(typist.press(key, modifiers), PASS);
            assert!(typist.wait(500).is_some());
            typist
        }
    }

    #[test]
    fn a_held_letter_types_once_and_then_opens_its_accents() {
        let mut typist = Typist::new();

        assert_eq!(typist.press(E, LOWER), PASS);
        assert_eq!(typist.press(E, LOWER), Answer::BLOCK);
        assert_eq!(typist.wait(499), None);
        assert_eq!(typist.wait(1).unwrap()[0], 'é');
        assert_eq!(typist.wait(500), None);
        assert_eq!(typist.press(E, LOWER), Answer::BLOCK);
    }

    #[test]
    fn a_quick_press_opens_nothing() {
        let mut typist = Typist::new();
        typist.press(E, LOWER);
        typist.release(E);

        assert_eq!(typist.long_press.opens_in(typist.now), None);
        assert_eq!(typist.wait(500), None);
        assert_eq!(typist.press(E, LOWER), PASS);
        assert_eq!(typist.long_press.held(), Some('E'));
    }

    #[test]
    fn shift_or_caps_lock_offers_capitals() {
        let mut typist = Typist::new();
        typist.press(E, UPPER);

        assert_eq!(typist.wait(500).unwrap()[0], 'É');
    }

    #[test]
    fn a_held_command_repeats_and_opens_nothing() {
        let mut typist = Typist::new();

        assert_eq!(typist.press(S, CTRL), PASS);
        assert_eq!(typist.press(S, CTRL), PASS);
        assert_eq!(typist.wait(500), None);
    }

    #[test]
    fn nothing_opens_outside_a_text_field() {
        let mut long_press = LongPress::new();
        let now = Instant::now();

        assert_eq!(long_press.press(E, LOWER, now, || false), PASS);
        assert_eq!(long_press.press(E, LOWER, now, || false), PASS);
        assert_eq!(long_press.opens_in(now), None);
    }

    #[test]
    fn another_key_keeps_the_letter() {
        let mut typist = Typist::new();
        typist.press(E, LOWER);
        assert_eq!(typist.press(Key::Letter('T'), LOWER), PASS);

        // An accent would have replaced the T.
        assert_eq!(typist.wait(500), None);
    }

    #[test]
    fn a_number_or_enter_picks_an_accent() {
        let mut typist = Typist::hold(E, LOWER);
        let picked = typist.press(Key::Digit(2), LOWER);
        assert_eq!(picked, Answer::block(Effect::Replace('è')));

        let mut typist = Typist::hold(E, LOWER);
        typist.press(Key::Right, LOWER);
        let picked = typist.press(Key::Enter, LOWER);
        assert_eq!(picked, Answer::block(Effect::Replace('è')));
    }

    #[test]
    fn a_number_without_an_accent_does_nothing() {
        let mut typist = Typist::hold(Key::Letter('N'), LOWER);

        assert_eq!(typist.press(Key::Digit(3), LOWER), Answer::BLOCK);
        assert_eq!(typist.long_press.selected(), Some(0));
    }

    #[test]
    fn the_arrows_stop_at_the_ends() {
        let mut typist = Typist::hold(Key::Letter('N'), LOWER);

        for (key, selected) in [(Key::Left, 0), (Key::Right, 1), (Key::Right, 1)] {
            let answer = typist.press(key, LOWER);
            assert_eq!(answer, Answer::block(Effect::Highlight(selected)));
        }
    }

    #[test]
    fn a_letter_that_is_still_down_stays_quiet_after_the_popup() {
        let mut typist = Typist::hold(E, LOWER);
        let closed = typist.press(Key::Escape, LOWER);
        assert_eq!(closed, Answer::block(Effect::Close));

        assert_eq!(typist.press(E, LOWER), Answer::BLOCK);
        typist.release(E);
        assert_eq!(typist.press(E, LOWER), PASS);
    }

    #[test]
    fn typing_on_closes_the_popup() {
        let closes = Answer::pass(Some(Effect::Close));

        let mut typist = Typist::hold(E, LOWER);
        typist.release(E);
        assert_eq!(typist.press(E, LOWER), closes, "the same letter again");
        assert!(typist.wait(500).is_some(), "and it can be held again");

        for key in [Key::Letter('T'), Key::Digit(0), SHIFT_KEY] {
            assert_eq!(Typist::hold(E, LOWER).press(key, LOWER), closes);
        }

        let mut typist = Typist::hold(E, LOWER);
        assert_eq!(typist.press(Key::Left, CTRL), closes, "a command");
    }

    #[test]
    fn letting_go_of_shift_keeps_the_popup() {
        let mut typist = Typist::hold(E, UPPER);
        typist.release(SHIFT_KEY);
        typist.release(E);

        let picked = typist.press(Key::Digit(1), LOWER);
        assert_eq!(picked, Answer::block(Effect::Replace('É')));
    }

    #[test]
    fn a_click_counts_only_while_the_popup_is_open() {
        let mut typist = Typist::hold(E, LOWER);

        assert!(typist.long_press.close());
        assert!(!typist.long_press.close());
    }
}
