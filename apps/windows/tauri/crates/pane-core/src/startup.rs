//! Whether Pane opens its window when it starts.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::store::StoredValue;

/// In the command that Windows runs at sign-in.
const HIDDEN: &str = "--hidden";

/// The run before this one.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
pub struct LastRun {
    pub version: String,
}

/// The command that Windows runs at sign-in. The quotes keep a path with spaces
/// together.
pub fn run_command(exe: &Path) -> String {
    format!("{} {HIDDEN}", old_run_command(exe))
}

/// What Pane wrote before it could start hidden.
pub fn old_run_command(exe: &Path) -> String {
    format!("\"{}\"", exe.display())
}

/// Stays in the tray at sign-in. An update starts Pane again with the arguments it
/// had, but then the user is waiting for the window.
pub fn starts_hidden(
    args: impl IntoIterator<Item = String>,
    version: &str,
    last_run: &StoredValue<LastRun>,
) -> bool {
    let is_updated = last_run.get().version != version;

    if is_updated {
        last_run.update_even_if_unsaved(|run| run.version = version.into());
    }

    !is_updated && args.into_iter().any(|arg| arg == HIDDEN)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::temp_folder;

    #[test]
    fn quotes_the_path() {
        let command = run_command(Path::new(r"C:\Program Files\Pane\pane.exe"));
        assert_eq!(command, r#""C:\Program Files\Pane\pane.exe" --hidden"#);
    }

    #[test]
    fn hides_at_sign_in_but_not_right_after_an_update() {
        let last_run = StoredValue::open(temp_folder().join("last-run.json"));
        let hidden = |args: &[&str], version| {
            let args = args.iter().map(ToString::to_string);
            starts_hidden(args, version, &last_run)
        };

        assert!(!hidden(&["pane.exe", "--hidden"], "1"));
        assert!(hidden(&["pane.exe", "--hidden"], "1"));
        assert!(!hidden(&["pane.exe"], "1"));
        assert!(!hidden(&["pane.exe", "--hidden"], "2"));
        assert!(hidden(&["pane.exe", "--hidden"], "2"));
    }
}
