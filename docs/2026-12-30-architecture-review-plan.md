---
title: Architecture Review
type: plan
status: shipped
created: 2026-12-30
updated: 2026-12-30
---

# Architecture Review

A second look, after the [refactor](2026-12-30-architecture-refactor-plan.md):
where does one decision still live in several places? Each of these five did, and
each had bugs because of it. All were found by reading the code. The rules now have
tests with fake devices, but nothing was tried on real hardware yet.

| Decision                               | Now lives in                          |
| -------------------------------------- | ------------------------------------- |
| What a saved preset holds              | `Lights::preset`, `Monitors::preset`  |
| What the light strip shows             | `Strip` in `pane-core`                |
| What a key does while a letter is held | `LongPress` in `pane-core`            |
| Which window a capture shows in        | `services/capture_flow.rs`            |
| Which keys may be a global shortcut    | `check` in `pane-core/src/hotkeys.rs` |

## Choices

- **A preset holds only lights that Pane has set.** A light that was never set, or
  that Pane cannot control, stays out. It used to be saved as white at 75%.
- **A monitor control without a value stays out of a preset.** Applying the preset
  leaves it alone. In the file it is `null`; older files still load.
- **Screen sync wins over a picked color.** The color is kept, and shows once sync
  stops.
- **A shortcut needs Ctrl, Alt or the Windows key,** except F1 to F24. One that was
  saved before keeps working.
- **The preview shows why a capture failed.** It is the only window that is sure to
  be free: shortcuts work while the main window is hidden.

## Left as it is

- Captures and popups use the main screen only.
- Sync is for the strip alone, not for every light.
