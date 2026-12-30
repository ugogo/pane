//! What went wrong in the background since Pane started, for the Diagnostics page.
//! An error that the user waits for goes to them instead.

use std::collections::VecDeque;
use std::sync::{Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

const KEPT: usize = 50;

static PROBLEMS: Mutex<Problems> = Mutex::new(Problems::new());

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Problem {
    pub text: String,
    /// The last time, in milliseconds since 1970.
    pub at: u64,
    /// How often it happened.
    pub count: u32,
}

/// Takes the same as `format!`.
#[macro_export]
macro_rules! problem {
    ($($text:tt)*) => {
        $crate::problems::note(format!($($text)*))
    };
}

/// Use [`problem!`](crate::problem) instead.
pub fn note(text: String) {
    eprintln!("{text}");

    let at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as u64);

    PROBLEMS
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .add(text, at);
}

/// The latest one first.
pub fn recent() -> Vec<Problem> {
    let problems = PROBLEMS.lock().unwrap_or_else(PoisonError::into_inner);
    problems.0.iter().rev().cloned().collect()
}

/// The latest one last.
struct Problems(VecDeque<Problem>);

impl Problems {
    const fn new() -> Self {
        Self(VecDeque::new())
    }

    /// One that comes back again and again takes a single place.
    fn add(&mut self, text: String, at: u64) {
        let known = self.0.iter().position(|problem| problem.text == text);
        let count = known
            .and_then(|index| self.0.remove(index))
            .map_or(0, |problem| problem.count);

        self.0.push_back(Problem {
            text,
            at,
            count: count.saturating_add(1),
        });

        if self.0.len() > KEPT {
            self.0.pop_front();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_problem_that_comes_back_takes_one_place() {
        let mut problems = Problems::new();

        for (text, at) in [("strip", 1), ("audio", 2), ("strip", 3)] {
            problems.add(text.into(), at);
        }

        let expected = [("audio", 2, 1), ("strip", 3, 2)].map(|(text, at, count)| Problem {
            text: text.into(),
            at,
            count,
        });

        assert_eq!(problems.0, expected);
    }

    #[test]
    fn only_the_latest_problems_are_kept() {
        let mut problems = Problems::new();

        for number in 0..KEPT as u64 + 5 {
            problems.add(number.to_string(), number);
        }

        assert_eq!(problems.0.len(), KEPT);
        assert_eq!(problems.0[0].text, "5");
    }
}
