# AGENTS.md

## Stack

**Pane** is a Windows desktop utility suite: **Light Controls** and
**CleanShot** in one modular hub, with more modules expected over time.

- **Frontend**: TypeScript + React + Vite + TanStack Router + Pickle UI/Tailwind
- **Backend**: Rust + Tauri 2. Models and rules live in `apps/windows/tauri/crates/pane-core`, which has no Tauri or Windows code
- **Entry point**: `apps/windows/src/main.tsx` -> `apps/windows/tauri/src/lib.rs`

## Running the app

```powershell
pnpm run dev          # stop any existing dev session, then start fresh (Tauri + Vite)
pnpm run stop         # kill dev without restarting
```

`pnpm run dev` always restarts: it stops leftover `pane.exe`, `cargo`, and Vite
processes for this repo before launching. Concurrent calls serialize via a
repo-scoped lock — the later call wins. Prefer `pnpm run dev` over raw
`tauri dev` or `vite`.

For CDP-driven testing, set the env var before starting:

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
pnpm run dev
```

WebView2 then exposes Chrome DevTools Protocol on port 9222.

> **Security:** the CDP port has no authentication. Any local process can
> attach and drive Pane's Tauri IPC — screen capture, clipboard, startup
> registry, and hardware-lighting commands. Only enable CDP on a trusted dev
> machine, and never in a production build.

## Code style & quality

Formatting and linting are enforced; don't hand-format.

- **Frontend**: ESLint (flat config, `eslint.config.ts` — loaded natively, no
  jiti) + Prettier (`.prettierrc.json`). Plugins: typescript-eslint,
  react-hooks (incl. the React Compiler lints), react-refresh,
  react-you-might-not-need-an-effect, and react-doctor (`recommended`).
- **Rust**: rustfmt (`apps/windows/tauri/rustfmt.toml`) + clippy (`-D warnings`).
- **No `.js` config files**: ESLint config is TypeScript (`eslint.config.ts`);
  Windows app bundling uses Vite (`apps/windows/vite.config.ts`).
- **Warnings are errors**: lint runs with `--max-warnings 0`, so a warning
  fails the build/commit. Suppress a genuine false positive with a narrow
  `// eslint-disable-next-line <rule>` plus a one-line reason. Suppressions
  marked "existing debt" point at the plan phase that removes them; don't add
  new ones.

```powershell
pnpm run lint           # eslint . --max-warnings 0
pnpm run lint:fix       # eslint . --fix --max-warnings 0
pnpm run format         # prettier --write .
pnpm run format:check   # prettier --check .
pnpm run rust:fmt       # cargo fmt
pnpm run commands:gen   # update src/lib/commands.ts from the Rust commands
pnpm run rust:clippy    # cargo clippy --workspace --all-targets -- -D warnings
```

- **Format on save**: `.vscode/settings.json` enables format-on-save (Prettier
  for web assets, rustfmt for Rust) plus ESLint autofix. Install the
  recommended extensions when VS Code prompts.
- **Agents**: a `PostToolUse` hook (`.claude/settings.json` →
  `scripts/format-file.ts`) formats every file an agent writes, so agent edits
  match save-on-format output without a manual pass.
- **Pre-commit**: husky + lint-staged run Prettier + ESLint `--fix` on staged
  JS/TS and rustfmt on staged Rust; clippy runs when any Rust file is staged.
- **CI** re-checks `typecheck`, `lint`, `format:check`, the frontend build,
  `cargo fmt --check`, clippy, `cargo test`, and `tauri:gen:check`.
  A pull request skips the Rust steps when nothing under
  `apps/windows/tauri/` changed, and runs only `format:check` when only docs
  changed; pushes to `main` run everything. The frontend tests always run, in
  their own workflow (`frontend-tests.yml`). If Rust starts to read files outside
  its folder, add their path to "Detect Rust changes" in `ci.yml`.
- **React Compiler** is enabled (`apps/windows/vite.config.ts`), so components are auto-memoized. A component it cannot compile fails the build: keep `finally`, `?:`, `??` and `&&` out of `try` blocks by moving that code to a function outside the component. Don't hand-add
  `useMemo`/`useCallback` (the `react-compiler-no-manual-memoization` rule
  enforces this). Effects that need the latest props/state without re-subscribing
  use `useEffectEvent`; data fetched in an effect sets state from a deferred
  `.then`/`.catch` callback so it doesn't trip `set-state-in-effect`.

## Frontend tests

`pnpm run test` builds the frontend and runs Playwright (`apps/windows/tests/`)
against it, with a fake Rust backend. Run
`pnpm --filter @pane/windows exec playwright install chromium` once first.

- `views.spec.ts` compares every view with an image in `tests/screenshots/`.
  Images are compared on Linux only, because fonts render differently elsewhere.
- After an intended visual change, download `playwright-report` from the failed
  CI run and replace the image with the new one. On Linux, run
  `pnpm --filter @pane/windows test --update-snapshots`. Look at the image before
  committing it.
- A test also fails on any console error, and on a call that the real backend
  would refuse: a command that is missing from `lib.rs` or belongs to another
  window.
- Add a reply to `tests/fake-data.ts` for a new command that returns data.
- Press a key on a slider with `pane.pressSlider`: the browser drops one that comes before it has drawn the slider.

## UI Guidelines

- Windows uses pinned `@pickle-ui/react` primitives through `@pickle-ui/react/styles.css`, compiled by Vite through `apps/windows/src/styles/app.css` after Tailwind as documented by Pickle. Import each component from its subpath (`@pickle-ui/react/button`).
- Before building Windows UI, read `apps/windows/node_modules/@pickle-ui/react/skills/pickle-ui-react/SKILL.md`: it documents the installed version.
- Icons inside a Pickle button go through `<Button.Icon icon={XIcon} />`, which sizes them; an icon-only button also takes an `icon*` size and an `aria-label`.
- Windows enables TanStack Router `autoCodeSplitting` in `apps/windows/vite.config.ts`
  so route components ship as lazy chunks without hand-written `.lazy.tsx`
  route files.
- Keep composites DOM-native. Motion uses CSS and must respect `prefers-reduced-motion`: keep the fade, drop the movement.
- Motion uses the durations and `ease-out-strong` of Pickle, and transitions instead of keyframes for what the user can turn around halfway. Nothing moves because of a key, such as closing the preview with Esc or moving through the accents.
- How an action went belongs in a toast, through `useNotify` from `src/lib/use-notify.ts`. Say nothing when the page already shows it. What the user did not ask for, such as the update check at the start, never interrupts: show it on its own page. `PageStatus` is only for what is wrong with what the page shows.
- Nothing may move by itself after a page appears. Wait for all of its data behind `PageSpinner`, or keep the space free.
- What a button does goes in a `Hint`. The preview and the zoom use `title`: their windows are small and would cut a tooltip off.
- Long text gets `truncate` with a `title`, or wraps with `wrap-anywhere`. `tests/worst-case.spec.ts` opens every page with awkward data and small windows, and fails when something sticks out or moves.
- `app-boot-failure.tsx` shows when Pane cannot start. It uses no Pickle, Tailwind or tokens, because those may be what is broken.
- Optimize the main window for the default 800–900 px width.
- Icons: `lucide-react` in the Windows app with the `Icon` suffix (`PenIcon`, not `Pen`). Do not add other icon libraries.

### UI surfaces

Use the colors of Pickle, with an opacity where needed (`bg-foreground/10`). `apps/windows/src/styles/app.css` adds a few for what lies on top of a capture or the desktop. Pickle's `outline` fill is opaque, so its buttons and badges can lie there as they are:

| Surface                               | Implementation                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Page background                       | `bg-background` on shell content                                                                                      |
| Cards                                 | Pickle `Card` / `Card.Content`                                                                                        |
| Inset panels, device lists            | `bg-muted` + `border-border`                                                                                          |
| Section separators on muted           | Pickle `Separator` with `bg-foreground/14`                                                                            |
| Popup overlays (transparent webviews) | `bg-preview-overlay`, `bg-selection-dim`, `shadow-popup`. `bg-muted` is translucent, so use `bg-popover` or `bg-card` |

Shared Windows composites: `Hint`, `LabeledSlider`, `PageStatus`, `PageSection`, `SettingCard` in
`apps/windows/src/components/`.

Button variants: `default` for the one main action of a card, `outline` for the others (Refresh, Change), `ghost` for list rows and quiet actions (a device, Save preset), `secondary` for preset names. A button that stays pressed is a Pickle `Toggle`, and the tools of the editor are a `Toggle.Group`. Only the color swatches are buttons, which show the choice with a ring.

The title of a card is a `Card.Title`. It renders an `h3`: outside a `PageSection`, make it an `h2` with `render={(props) => <h2 {...props} />}`.

### Folders

- `src/features/<module>/` holds the page of a module, its hooks and its calculations. A file in `src/routes/` only connects a URL to a page.
- `src/routes/_main/` holds the pages of the main window. The router gives them the shell (`components/shell/main-layout.tsx`), so popups never load it, and have no query client.
- To add a module, add its route there and its entry in `components/shell/modules.ts`.
- A stylesheet lies next to the only component that uses it.
- `components/shell/use-outside-changes.ts` updates the pages when the tray, a key or Windows changes something. A page does not listen itself.
- `src/components/` and `src/lib/` hold what several modules use. For presets, use `usePresets` and `PresetBar` from `components/presets/`.

## Rust / Tauri guidelines

### `pane-core`

Put models, validation, calculations and file formats in `pane-core`, with tests. It must not depend on `tauri` or `windows`, so its tests run anywhere:

```powershell
cd apps/windows/tauri
cargo test -p pane-core
```

### Settings

Every saved setting is a field of `Settings` in `pane-core`, one JSON file each. Read and change them through `settings()` from `apps/windows/tauri/src/settings.rs`; don't write files yourself. A new field in an existing file needs a default, so older files still load.

### Layers

- `platform/` talks to devices and Windows. It holds no state and no rules.
- `services/` joins `platform` and `pane-core`, and owns the state. Commands, hotkeys and power events all call these.
- `commands/` only passes a call on to a service, through a queue. When there is no rule to apply, as for sound, it calls `platform` directly.

To support a new kind of light, implement `LightDriver` in `platform/` and add it to `services/lights.rs`. The Lights page, presets, sleep and wake then work without changes.

The drivers are traits in `pane-core` (`LightDriver`, `MonitorDriver`, `StripPort`), so its tests use fake devices.

These modules own a decision that several threads or pages need. Ask them; don't decide again elsewhere:

- `pane-core/src/strip.rs`: what the light strip shows. Nothing else writes to the strip.
- `pane-core/src/accents.rs`: what a key press does while a letter is held. The keyboard hook only carries it out.
- `pane-core/src/startup.rs`: whether Pane starts in the tray.
- `pane-core/src/tray.rs`: what the items of the tray menu do. Call `tray::refresh` when something that the menu lists has changed.
- `pane-core/src/presets.rs`: `Undo` saves, deletes and brings back presets. Don't change a list of presets without it.
- `services/restore.rs`: bringing the lights and screen sync back after a start or a wake-up, with further tries for a slow USB device.
- `services/capture_flow.rs`: which window a capture shows in, and where its errors go.
- `Lights::preset` and `Monitors::preset`: what a saved preset holds. A page only sends a name, and shows the state that a command returns.

### Commands in TypeScript

`apps/windows/src/lib/commands.ts` is generated from the Rust source; never edit it. After changing a command, or a type that one uses, run:

```powershell
pnpm run commands:gen
```

A test in `pane-core` fails when the file is out of date. A type that reaches the UI needs a name that no other Rust type has (`MonitorPreset`, not `Preset`). An event payload that no command uses goes in `MORE_TYPES` in `crates/pane-core/tests/typescript.rs`.

### Errors

Return `pane_core::Result`. Give an error a precise `ErrorCode` when the UI or a test could act on it; otherwise use `.map_err(Error::failed)`, or `?` on a text. In the frontend, call commands through `src/lib/invoke.ts` and show errors with `formatAppError`, never `String(error)`.

Report what goes wrong in the background, where nobody waits for it, with `pane_core::problem!` instead of `eprintln!`. The Diagnostics page lists it.

### Sync commands deadlock window creation

`async fn` is required for any command that creates, closes, or reconfigures a window. Sync commands run on the main thread; `WebviewWindowBuilder::build()` also needs the main thread — you get a silent deadlock, the window appears as `about:blank`, and all subsequent IPC hangs.

### Images

Do not send an image through a command: as base64 in JSON it is a third larger and has to be read twice. A command returns an address (`http://capture.localhost/…`), which `apps/windows/tauri/src/capture_images.rs` serves, and an `<img crossOrigin="anonymous">` loads it. The other way, a command takes a `tauri::ipc::Request` and gets the plain bytes.

### Slow work freezes every window

A plain `fn` command runs on the main thread. A command that talks to a device, encodes an image or may wait must be an `async fn` that hands its work to a queue in `apps/windows/tauri/src/hardware.rs`:

```rust
#[tauri::command]
pub async fn dx_light_off() -> Result<(), String> {
    LIGHTS.run(dx_light_off_inner).await
}
```

Keep the hotkey commands synchronous: they hold a lock that the shortcut handler, on the main thread, also takes.

### Which window may call a command

Each command belongs to one window, listed in `owner` in `apps/windows/tauri/src/commands/mod.rs`. Unlisted commands belong to the main window, so add a line there for a command that a popup calls.

### Popup windows

Every window but the main one is a `Popup` in `apps/windows/tauri/src/popups.rs`, which builds, places, shows and hides them. Do not use `WebviewWindowBuilder` elsewhere: `WebviewUrl::App("index.html?view=…")` drops the query string silently, and a window placed by hand misses the taskbar or the screen scale.

To add one:

1. Add it to `Popup`, with its label, route and title.
2. Add its place to `Screen` in `crates/pane-core/src/placement.rs`, with a test, and to `popups::open`.
3. Add its file in `apps/windows/src/routes/`, outside `_main/`.
4. Add its label to `apps/windows/tauri/capabilities/`, and its commands to `owner`.

The popups are placed on the main screen, in logical pixels. The accents follow the caret to any monitor, so they use `Display` and physical pixels.

The area selector, the preview and the zoom are `content_protected`, so they never appear in a capture. That hides them from screen sharing too.

### Multi-step flows that destroy windows

Orchestrate from Rust, not JS. If JS calls `await closeWindowA()` and then `await nextStep()`, the JS context dies the moment the window closes and the rest of the chain is silently cancelled. Put the whole sequence in one `async fn` Tauri command. See `take_area` in `apps/windows/tauri/src/services/capture_flow.rs` for the pattern.

### `xcap::Monitor` is `!Send`

Drop the `Monitor` before any `.await`. Tauri async commands need everything held across an await to be `Send`.

### Capability manifests and generated schemas

Edit permissions in `apps/windows/tauri/capabilities/*.json` (source of truth), not by hand in `apps/windows/tauri/gen/schemas/`.

After changing any capability manifest, regenerate and **commit** the tracked output:

```powershell
pnpm run tauri:gen
git add apps/windows/tauri/gen/schemas/
```

`pnpm run tauri:gen` runs `cargo build`, which invokes `tauri_build` and refreshes `capabilities.json`, `acl-manifests.json`, and the desktop/windows schema JSON under `apps/windows/tauri/gen/schemas/`. Pre-commit runs this automatically when a staged diff touches `apps/windows/tauri/capabilities/`; CI enforces a clean tree via `pnpm run tauri:gen:check`.

### Common dev signals

- Vite web frontend: `http://localhost:8081` (see `tauri.conf.json`)
- CDP target list: `http://localhost:9222/json/version`
- `pane.exe` exit code `0xffffffff` = Rust panic. Re-run with `$env:RUST_BACKTRACE=1`.
- Port 8081 already in use: `Get-NetTCPConnection -LocalPort 8081 -State Listen` to find the owner.

## Git

Use Conventional Commits: `feat: …`, `fix: …`, `refactor: …`, etc. The `.husky/commit-msg` hook checks this.
