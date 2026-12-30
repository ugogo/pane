---
title: Architecture Analysis & Refactor Plan
type: plan
status: shipped
created: 2026-12-30
updated: 2026-12-30
---

# Architecture Analysis & Refactor Plan

Pane works, and its lint and formatting gates are strict. It behaves like legacy
code for one reason: nothing automated proves a change is safe. So this plan
builds the safety net first, then fixes the bugs the analysis found, and only
then moves code around.

**How sure each finding is.** _Confirmed_: seen in a build, or reproduced.
_Read_: follows from the code, not reproduced on Windows. _Suspected_: the
mechanism is proven, the effect in Pane is not.

## 1. How it is built today

```
Windows app (React)  ──invoke()──▶  85 Tauri commands (Rust)  ──▶  DDC, HID, WinRT, audio, GDI/DXGI
  1 main window                       commands/*.rs hold the IPC layer,
  5 popup windows                     the logic, the state and the storage
```

- **Rust: about 7,000 lines in 25 files.** Each `commands/*.rs` file mixes the
  IPC handler, the domain logic, a global `static` for state and its own JSON
  file. There is no layer to test without Windows, a window and hardware.
- **Frontend: one file per route.** `image-editor.tsx` alone is about 2,900
  lines; `lights.tsx` and `display.tsx` follow.
- **The contracts are written by hand.** `lib/commands.ts` mirrors Rust types,
  and nothing compares the two.

What is worth keeping: the per-popup windows, orchestration of window flows from
Rust, TanStack Query, and the strict lint rules.

## 2. Findings

### Bugs and risks to users

| #   | Finding                                                                                                                                                                                                                                                                                                                         | Confidence |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| B1  | **An unreadable settings file erases your data.** Files are overwritten in place. If one is cut short, it loads as empty, and the next save makes that permanent: presets, hotkeys, light state. Fixed by `store.rs`.                                                                                                           | Read       |
| B2  | **Setting a hotkey that is already taken loses the old one.** `set_capture_hotkey` unregisters the previous shortcut before trying the new one. A saved hotkey that another app holds when Pane starts is also dropped at the next hotkey change. Fixed: the old shortcut is released only once the new one works and is saved. | Read       |
| B3  | **Hardware calls can freeze the window.** 65 of the 85 commands are synchronous, so they run on the main thread. They include monitor reads that sleep between retries and captures that back off for up to 900 ms. Fixed: slow commands run in one queue per device family (`hardware.rs`).                                    | Read       |
| B4  | **A slider change made just before leaving a page is lost.** `useDebouncedWrite` cancels pending writes on unmount instead of sending them. Fixed, along with the same bug in the screen-sync settings.                                                                                                                         | Read       |
| B6  | **32 commands accept calls from any Pane window**, including full-screen capture and `accent_select`. The others check the caller with `require_window`. Fixed: every command belongs to one window, the main one by default (`owner` in `commands/mod.rs`).                                                                    | Read       |

### Things that look on, but are off

| #   | Finding                                                                                                                                                                                                                                                                                                         | Confidence |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| O1  | **React Compiler does not run on Windows.** `vite.config.ts` passes its preset as a plain Vite plugin, which does nothing; it needs `@rolldown/plugin-babel`. The lint rules still forbid manual memoization, so nothing is memoized at all. Fixed: it runs, and a component it cannot compile fails the build. | Confirmed  |
| O2  | **CI ran no tests.** The Rust tests were never run, nor compiled. Fixed: both the Rust and the frontend tests run.                                                                                                                                                                                              | Confirmed  |
| O3  | **The commit message hook never runs.** It lives in `.githooks`; Husky points Git at `.husky/_`. Fixed: it moved to `.husky`.                                                                                                                                                                                   | Read       |

### Structure that makes changes expensive

| #   | Finding                                                                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Settings go through one `store.rs`, but six modules each work out their own path, split between Local and Roaming folders. Fixed: one `Settings` struct opens them all from the Roaming folder.          |
| S2  | Lights are dispatched on strings (`msi`, `dxlight`, `dynamic:…`) in five places. A new device means editing all of them. Fixed: it means one `LightDriver`, plus an icon if wanted.                      |
| S3  | Every Rust error is a `String`, so the UI can only print it. Fixed: errors carry a code.                                                                                                                 |
| S4  | The capture flow exists twice: `commit_region_capture` copies `capture_region` but misses its retry after a GPU reset (fixed). Window placement is repeated four times. Images cross IPC as base64 text. |
| S5  | The image editor's types, reducer, geometry, drawing, gestures and views share one file.                                                                                                                 |
| S6  | The preset bar and its handlers are duplicated between lights and display; the module list is duplicated between the shell and the router.                                                               |
| S7  | Leftovers: 9 unused wrappers in `commands.ts` (removed), unused `--app-*` tokens, old `?view=` redirects, and a skill stored twice.                                                                      |

## 3. Target

```
apps/windows/tauri/
  crates/pane-core/     No Tauri, no Windows. Builds and tests on Linux.
    store               One JSON store: atomic write, backup, version, lock
    lights, display     Models, presets, and the device traits
    error               One typed error, serialized with a code
  src/
    platform/           DDC, HID, WinRT, audio, capture: implement the traits
    services/           Own the state
    commands/           Thin: check the window, call a service off the main thread

apps/windows/src/
  features/{capture,image-editor,display,sound,lights,accent,system}/
    page, hooks, components, pure logic with tests
  lib/commands.ts       Commands and types generated from Rust
  routes/               Only wire a feature to a URL
```

Rules that keep it that way:

- `pane-core` never depends on `tauri` or `windows`.
- A command contains no logic. Its allowed windows are part of its declaration.
- Hardware access goes through one worker per device family, so slow calls queue
  instead of blocking the window.
- A feature does not import from another feature.

## 4. Phases

Each phase ships on its own and leaves `main` releasable. A line below is about
one pull request.

### Phase 0: Safety net

1. ~~CI: `cargo test`, and clippy with `--all-targets`.~~ Done.
2. ~~Frontend tests: Playwright against the built app with a fake Rust backend,
   comparing screenshots of 14 views.~~ Done. Vitest joins with the first pure
   logic to test, in phase 4.
3. ~~Turn React Compiler on, then check that the built chunks contain its output.~~
   Done.
4. ~~Fix or remove the commit message hook.~~ Done.

_Done when:_ a broken screen, a failing Rust test or a disabled compiler turns CI
red.

### Phase 1: Fix the bugs, in place

One small pull request each, with a test where the code allows it: ~~B1 (atomic
write, keep the unreadable file as a backup, lock)~~, ~~B2~~, ~~B3~~, ~~B4~~, ~~B6~~. All done.

_Done when:_ B1, B2, B3, B4 and B6 are closed.

### Phase 2: Rust core

1. ~~Create `pane-core` and move the models and their tests into it.~~ Done. The
   hotkey tests stay in the app: they use Tauri's shortcut parser.
2. ~~One store for every settings file, migrating existing files without loss.~~
   Done: `Settings` in `pane-core`, one folder. File formats are unchanged, so
   they need no version number yet.
3. ~~A typed error with a stable code.~~ Done: `pane_core::Error`, which reaches the
   UI as a `CommandError`.
4. ~~A trait per kind of light and typed ids to replace the string dispatch.~~ Done:
   `LightDriver` and `LightId`.
5. ~~Services for monitors, lights and audio, on top of the existing queues.~~ Done.
   Sound has no rules of its own, so its commands call `platform/audio.rs`.

_Done when:_ `pane-core` tests run on Linux, and no hardware call runs on the main
thread.

### Phase 3: Generated contracts

1. ~~Generate the TypeScript types and command wrappers from Rust; CI fails when
   they are out of date, as it already does for the Tauri schemas.~~ Done:
   `pane-core/tests/typescript.rs` writes `lib/commands.ts`.
2. ~~Delete the handwritten mirrors and the unused wrappers.~~ Done, along with the
   Rust commands behind the unused wrappers.

_Done when:_ renaming a Rust field breaks the TypeScript build.

### Phase 4: Frontend features

1. ~~Image editor: extract the geometry and the reducer with tests, then the
   canvas, the gestures and the views.~~ Done.
2. ~~One preset component for lights and display, with a Pickle dialog in place
   of `window.prompt`.~~ Done.
3. ~~Move the remaining routes into `features/`, with a single module list.~~
   Done.
4. ~~Use Pickle components where Pane has its own copy, and delete unused
   tokens.~~ Done.

_Done when:_ no route file exceeds about 150 lines, and the screenshots are
unchanged except where intended.

### Phase 5: Capture pipeline

1. ~~One capture path with one retry policy.~~ Done early, in phase 3.
2. ~~Shared window placement code.~~ Done: `popups.rs` and `pane-core/placement.rs`.
3. ~~Send images as binary rather than base64, and measure before and after.~~
   Done: Rust serves them at `http://capture.localhost`. With a 4K picture, on the
   build machine: 50 ms before and 28 ms after from the picture to the preview, and
   115 ms before and 75 ms after to load the image in the editor.

_Done when:_ both capture entry points run the same code, and time-to-preview is
no worse than today.

### Phase 6: Housekeeping

1. ~~Remove the leftovers in S7.~~ Done. The skill that is stored twice stays:
   `skills-lock.json` manages it, and Claude Code and other agents each read
   their own folder.
2. ~~Move the state of screen sync and of the shortcuts out of `commands/`.~~ Done:
   `services/screen_sync.rs` and `services/hotkeys.rs`.
3. ~~Bring `AGENTS.md` and `README.md` up to date.~~ Done.

## 5. Risks

| Risk                                          | Mitigation                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Hardware behaviour cannot be tested in CI     | Keep the `unsafe` and COM code as it is, behind traits. Run a short manual checklist on a real PC for each release. |
| The storage migration loses settings          | Read the old location, write the new one, never delete the old file. Test with real files.                          |
| Turning the compiler on changes effect timing | It is its own pull request, after the screenshot tests exist.                                                       |
| The refactor stalls halfway                   | Phases 0 and 1 are worth shipping even if nothing else follows.                                                     |

## 6. Decisions

| #   | Question                                  | Decision                                                                                                                                                                                     |
| --- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | What is the refactor for?                 | Making new modules cheap and safe to add. Every phase stays in, although no new module is planned yet. Behaviour stays frozen, apart from the listed bugs.                                   |
| D2  | A separate `pane-core` crate, or modules? | A crate: the compiler enforces the boundary, and its tests run on Linux.                                                                                                                     |
| D3  | Which generator for the TypeScript types? | Our own: a test in `pane-core` that reads the Rust source. `tauri-specta` 2 is still a release candidate and only runs on Windows; `ts-rs` covers types only and needs an attribute on each. |
| D4  | Is the iPhone companion still a product?  | No. The app, its server in Pane and the shared packages are removed.                                                                                                                         |
| D5  | Capture on several monitors?              | Not in this refactor: Pane captures the primary monitor only, and behaviour is frozen. Phase 5 makes it easier to add later.                                                                 |
