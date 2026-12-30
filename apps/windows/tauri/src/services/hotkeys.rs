use pane_core::hotkeys::{check, CaptureAction, Settings};
use pane_core::problem;
use pane_core::{Error, ErrorCode, Result};
use std::str::FromStr;
use std::sync::Mutex;
use tauri::{AppHandle, Wry};
use tauri_plugin_global_shortcut::{GlobalShortcut, GlobalShortcutExt, Shortcut};

use crate::settings::settings;

/// The system-wide shortcut registry; tests use a fake one.
trait Registry {
    fn register(&self, shortcut: Shortcut) -> Result<()>;
    fn unregister(&self, shortcut: Shortcut) -> Result<()>;
}

impl Registry for GlobalShortcut<Wry> {
    fn register(&self, shortcut: Shortcut) -> Result<()> {
        GlobalShortcut::register(self, shortcut).map_err(Error::failed)
    }

    fn unregister(&self, shortcut: Shortcut) -> Result<()> {
        GlobalShortcut::unregister(self, shortcut).map_err(Error::failed)
    }
}

struct Bindings {
    settings: Settings,
    /// Shortcuts Pane holds right now. A saved one is missing here when another
    /// app already had it.
    active: Vec<(CaptureAction, Shortcut)>,
}

impl Bindings {
    const fn new() -> Self {
        Self {
            settings: Settings {
                fullscreen: None,
                area: None,
            },
            active: Vec::new(),
        }
    }

    /// Register the saved shortcuts. One that fails stays in the settings, so
    /// the next launch tries it again.
    fn restore(&mut self, registry: &impl Registry, settings: Settings) {
        self.settings = settings;

        for action in CaptureAction::ALL {
            let Some(accelerator) = self.settings.get(action) else {
                continue;
            };

            let registered = parse(accelerator).and_then(|shortcut| {
                registry.register(shortcut)?;
                Ok(shortcut)
            });

            match registered {
                Ok(shortcut) => self.active.push((action, shortcut)),
                Err(e) => problem!("Failed to restore capture hotkey '{accelerator}': {e}"),
            }
        }
    }

    /// Bind `action` to `accelerator`, or clear it with `None`. On error the
    /// previous shortcut keeps working and stays saved.
    fn change(
        &mut self,
        registry: &impl Registry,
        action: CaptureAction,
        accelerator: Option<String>,
        save: impl FnOnce(&Settings) -> Result<()>,
    ) -> Result<()> {
        // Only here: one that was saved before this rule keeps working.
        accelerator.as_deref().map(check).transpose()?;

        let new = accelerator.as_deref().map(parse).transpose()?;
        let old = self.active_shortcut(action);

        if let Some(new) = new {
            self.reject_duplicate(action, new)?;
        }

        let added = new.filter(|_| new != old);

        if let Some(added) = added {
            registry.register(added).map_err(|e| {
                let message = format!("Failed to register that shortcut: {e}");
                Error::new(ErrorCode::ShortcutUnavailable, message)
            })?;
        }

        let mut settings = self.settings.clone();
        settings.set(action, accelerator);

        if let Err(e) = save(&settings) {
            if let Some(added) = added {
                unregister(registry, added);
            }

            return Err(e);
        }

        if let Some(old) = old.filter(|_| new != old) {
            unregister(registry, old);
        }

        self.settings = settings;
        self.active.retain(|(bound, _)| *bound != action);
        self.active.extend(new.map(|shortcut| (action, shortcut)));
        Ok(())
    }

    fn reject_duplicate(&self, action: CaptureAction, shortcut: Shortcut) -> Result<()> {
        let duplicate = CaptureAction::ALL
            .into_iter()
            .filter(|other| *other != action)
            .filter_map(|other| self.settings.get(other))
            .any(|accelerator| parse(accelerator) == Ok(shortcut));

        if duplicate {
            return Err(Error::new(
                ErrorCode::ShortcutUnavailable,
                "The other capture action already uses that shortcut.",
            ));
        }

        Ok(())
    }

    fn active_shortcut(&self, action: CaptureAction) -> Option<Shortcut> {
        self.active
            .iter()
            .find(|(bound, _)| *bound == action)
            .map(|(_, shortcut)| *shortcut)
    }

    /// Those with a saved shortcut that does nothing.
    fn inactive(&self) -> Vec<CaptureAction> {
        CaptureAction::ALL
            .into_iter()
            .filter(|action| self.settings.get(*action).is_some())
            .filter(|action| self.active_shortcut(*action).is_none())
            .collect()
    }

    fn action_for(&self, shortcut: &Shortcut) -> Option<CaptureAction> {
        self.active
            .iter()
            .find(|(_, active)| active == shortcut)
            .map(|(action, _)| *action)
    }
}

static BINDINGS: Mutex<Bindings> = Mutex::new(Bindings::new());

fn parse(accelerator: &str) -> Result<Shortcut> {
    Shortcut::from_str(accelerator).map_err(|e| Error::new(ErrorCode::InvalidInput, e.to_string()))
}

fn unregister(registry: &impl Registry, shortcut: Shortcut) {
    if let Err(e) = registry.unregister(shortcut) {
        problem!("Failed to release capture hotkey '{shortcut}': {e}");
    }
}

pub fn restore(app: &AppHandle) {
    BINDINGS
        .lock()
        .unwrap()
        .restore(app.global_shortcut(), settings().capture_hotkeys.get());
}

/// Call from the main thread only. Registering waits for the main thread, where
/// a pressed shortcut takes the same lock, so any other thread could deadlock.
pub fn change(app: &AppHandle, action: CaptureAction, accelerator: Option<String>) -> Result<()> {
    BINDINGS
        .lock()
        .unwrap()
        .change(app.global_shortcut(), action, accelerator, |new| {
            let saved = &settings().capture_hotkeys;
            saved.update(|saved| *saved = new.clone()).map(drop)
        })
}

/// The saved shortcuts, including one that another app holds now.
pub fn saved() -> Settings {
    BINDINGS.lock().unwrap().settings.clone()
}

/// The actions whose saved shortcut does nothing, because another app holds it.
pub fn inactive() -> Vec<CaptureAction> {
    BINDINGS.lock().unwrap().inactive()
}

pub fn action_for(shortcut: &Shortcut) -> Option<CaptureAction> {
    BINDINGS.lock().unwrap().action_for(shortcut)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use CaptureAction::{Area, Fullscreen};

    /// Refuses a shortcut someone already holds, as Windows does.
    #[derive(Default)]
    struct FakeRegistry(RefCell<Vec<Shortcut>>);

    impl FakeRegistry {
        fn holding(accelerators: &[&str]) -> Self {
            Self(RefCell::new(
                accelerators.iter().map(|a| parse(a).unwrap()).collect(),
            ))
        }

        fn holds(&self, accelerator: &str) -> bool {
            self.0.borrow().contains(&parse(accelerator).unwrap())
        }
    }

    impl Registry for FakeRegistry {
        fn register(&self, shortcut: Shortcut) -> Result<()> {
            if self.0.borrow().contains(&shortcut) {
                return Err("already registered".into());
            }

            self.0.borrow_mut().push(shortcut);
            Ok(())
        }

        fn unregister(&self, shortcut: Shortcut) -> Result<()> {
            self.0.borrow_mut().retain(|held| *held != shortcut);
            Ok(())
        }
    }

    fn saved(fullscreen: Option<&str>, area: Option<&str>) -> Settings {
        Settings {
            fullscreen: fullscreen.map(Into::into),
            area: area.map(Into::into),
        }
    }

    fn restored(registry: &FakeRegistry, settings: Settings) -> Bindings {
        let mut bindings = Bindings::new();
        bindings.restore(registry, settings);
        bindings
    }

    fn action_for(bindings: &Bindings, accelerator: &str) -> Option<CaptureAction> {
        bindings.action_for(&parse(accelerator).unwrap())
    }

    #[test]
    fn changing_a_shortcut_releases_the_old_one() {
        let registry = FakeRegistry::default();
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), None));

        bindings
            .change(&registry, Fullscreen, Some("Ctrl+2".into()), |settings| {
                assert_eq!(*settings, saved(Some("Ctrl+2"), None));
                Ok(())
            })
            .unwrap();

        assert!(!registry.holds("Ctrl+1"));
        assert_eq!(action_for(&bindings, "Ctrl+1"), None);
        assert_eq!(action_for(&bindings, "Ctrl+2"), Some(Fullscreen));
    }

    #[test]
    fn a_taken_shortcut_leaves_the_old_one_working() {
        let registry = FakeRegistry::holding(&["Ctrl+2"]);
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), None));

        let result = bindings.change(&registry, Fullscreen, Some("Ctrl+2".into()), |_| {
            panic!("must not save")
        });

        assert!(result.is_err());
        assert!(registry.holds("Ctrl+1"));
        assert_eq!(action_for(&bindings, "Ctrl+1"), Some(Fullscreen));
        assert_eq!(bindings.settings, saved(Some("Ctrl+1"), None));
    }

    #[test]
    fn a_failed_save_undoes_the_change() {
        let registry = FakeRegistry::default();
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), None));

        for accelerator in [Some("Ctrl+2".into()), None] {
            let result = bindings.change(&registry, Fullscreen, accelerator, |_| {
                Err("disk full".into())
            });

            assert!(result.is_err());
            assert!(!registry.holds("Ctrl+2"));
            assert!(registry.holds("Ctrl+1"));
            assert_eq!(action_for(&bindings, "Ctrl+1"), Some(Fullscreen));
            assert_eq!(bindings.settings, saved(Some("Ctrl+1"), None));
        }
    }

    #[test]
    fn a_shortcut_taken_at_startup_stays_saved() {
        let registry = FakeRegistry::holding(&["Ctrl+1"]);
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), None));
        assert_eq!(action_for(&bindings, "Ctrl+1"), None);
        assert_eq!(bindings.inactive(), [Fullscreen]);

        bindings
            .change(&registry, Area, Some("Ctrl+2".into()), |settings| {
                assert_eq!(*settings, saved(Some("Ctrl+1"), Some("Ctrl+2")));
                Ok(())
            })
            .unwrap();
        assert_eq!(bindings.inactive(), [Fullscreen]);

        // The same one again works once the other app is closed.
        registry.0.borrow_mut().clear();
        bindings
            .change(&registry, Fullscreen, Some("Ctrl+1".into()), |_| Ok(()))
            .unwrap();
        assert_eq!(bindings.inactive(), []);
    }

    #[test]
    fn setting_the_same_shortcut_again_keeps_it() {
        let registry = FakeRegistry::default();
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), None));

        bindings
            .change(&registry, Fullscreen, Some("Control+1".into()), |_| Ok(()))
            .unwrap();

        assert!(registry.holds("Ctrl+1"));
        assert_eq!(action_for(&bindings, "Ctrl+1"), Some(Fullscreen));
    }

    #[test]
    fn both_actions_cannot_share_a_shortcut() {
        let registry = FakeRegistry::default();
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), None));

        assert!(bindings
            .change(&registry, Area, Some("Ctrl+1".into()), |_| Ok(()))
            .is_err());
        assert_eq!(action_for(&bindings, "Ctrl+1"), Some(Fullscreen));
    }

    #[test]
    fn a_key_that_people_type_with_is_refused_but_kept_when_saved() {
        let registry = FakeRegistry::default();
        let mut bindings = restored(&registry, saved(Some("A"), None));
        assert_eq!(action_for(&bindings, "A"), Some(Fullscreen));

        let result = bindings.change(&registry, Area, Some("Tab".into()), |_| {
            panic!("must not save")
        });

        assert!(result.is_err());
        assert!(!registry.holds("Tab"));
    }

    #[test]
    fn clearing_releases_the_shortcut() {
        let registry = FakeRegistry::default();
        let mut bindings = restored(&registry, saved(Some("Ctrl+1"), Some("Ctrl+2")));

        bindings
            .change(&registry, Fullscreen, None, |settings| {
                assert_eq!(*settings, saved(None, Some("Ctrl+2")));
                Ok(())
            })
            .unwrap();

        assert!(!registry.holds("Ctrl+1"));
        assert_eq!(action_for(&bindings, "Ctrl+2"), Some(Area));
    }
}
