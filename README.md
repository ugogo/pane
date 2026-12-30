# Pane

Pane is a Windows desktop utility hub for small, fast system tools. It currently
brings **Light Controls** and **CleanShot-style capture** into one Tauri app,
with more modules intended to fit into the same dashboard over time.

## Modules

- **Light Controls**: MSI Mystic Light, Windows Dynamic Lighting devices, and
  DxLight control with saved state and wake restore.
- **CleanShot**: fullscreen and region capture, floating preview, clipboard,
  save-to-desktop, shutter sound, and global capture hotkeys.
- **Infrastructure**: tray resident app, hide-to-tray, single-instance focus,
  startup registry toggle, metrics, packaging, and updater support.

## Stack

- **Frontend**: TypeScript + React + Vite + TanStack Router + Pickle UI + Tailwind
- **Backend**: Rust + Tauri 2
- **Entry point**: `apps/windows/src/main.tsx` -> `apps/windows/tauri/src/lib.rs`

## Commands

```powershell
pnpm run dev          # stop any existing dev session, then start fresh (Tauri + Vite)
pnpm run build        # production build
pnpm run typecheck    # TypeScript check
pnpm run stop         # kill dev without restarting
```

`pnpm run dev` always restarts: it stops leftover `pane.exe`, `cargo`, and Vite
processes for this repo before launching. Concurrent calls serialize via a
repo-scoped lock — the later call wins. Prefer `pnpm run dev` over raw
`tauri dev` or `vite`.

For CDP-driven WebView2 testing:

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
pnpm run dev
```

> **Security:** the remote-debugging port has no authentication. Any local
> process can attach and drive Pane's Tauri IPC — including screen capture,
> clipboard, startup-registry, and hardware-lighting commands. Only enable CDP
> on a trusted dev machine, and never in a production build.

## Project layout

```
apps/windows/
|-- src/                   # The windows, in React
|   |-- features/          # One folder per module: page, hooks, calculations
|   |-- routes/            # Connects a URL to a page
|   |-- components/, lib/  # What several modules use
|   `-- styles/app.css
|-- tests/                 # Playwright, against a fake Rust backend
`-- tauri/                 # The app, in Rust
    |-- crates/pane-core/  # Models and rules, without Tauri or Windows
    `-- src/
        |-- platform/      # Devices and Windows
        |-- services/      # Joins the two, and owns the state
        |-- commands/      # What the windows can call
        `-- popups.rs      # Every window but the main one
```

## Settings

- One JSON file per setting, in `%APPDATA%\pane.prod\` for the released build and `%APPDATA%\pane.dev\` for `pnpm run dev`. Files that older versions kept in `%LOCALAPPDATA%` are copied there.
- A settings file Pane cannot read is kept next to the new one as `<name>.unreadable-1`

## Releases

Pane builds a signed NSIS installer with Tauri. The updater checks:

```text
https://github.com/ugogo/pane/releases/latest/download/latest.json
```

Two independent signatures are involved, and they must not be conflated:

- **Updater signing** (minisign): signs `latest.json` / the installer artifact
  so the Tauri updater accepts it. Configured by
  `scripts/prepare-release-artifacts.ps1`.
- **Authenticode / code signing** (Windows cert): signs the sparse identity
  MSIX so Windows registers package identity. Configured by
  `scripts/build-identity-package.ps1`. Pane is a personal app and ships
  **self-signed** releases — `scripts/prepare-release-artifacts.ps1` does this
  automatically with no cert or flag, and the installer's POSTINSTALL hook trusts the bundled
  public cert per-machine so the package registers. The tradeoff is that each
  installing machine trusts a cert generated on the build host. (For a real CA
  cert later, call `build-identity-package.ps1` directly without
  `-DevSelfSigned` and supply `-PfxPath` + `PANE_SIGNING_PFX_PASSWORD`.)

### Build identities

Dev (`pnpm run dev`) and the installed release use distinct Tauri identifiers —
`pane.dev` and `pane.prod` — so they can run side by side (the single-instance
lock keys on the identifier). Every per-identifier store
(`capture-hotkeys.json`, brightness presets, accent setting, `lights.json`) is
scoped under the identifier, so the two builds never share settings.

This renamed the released identity from the old `dev.pane.app`, so upgrading
across the rename is a one-time migration: the new release installs
**side-by-side** (the old `dev.pane.app` install is not upgraded in place —
uninstall it manually), and the prod app starts with fresh settings.
