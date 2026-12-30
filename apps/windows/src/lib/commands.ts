// Generated from the Rust source by `pnpm run commands:gen`. Do not edit.

import { invoke } from '@/lib/invoke';

export interface AccentPayload {
  accents: string[];
}

/**
 * Screen-sync tuning, persisted so it survives restarts. Units match the
 * loop's internal ones: `brightness` and `warmth`/`saturation` are factors
 * (not percentages), `zones`/`fps` are counts.
 */
export interface AmbientSettings {
  brightness: number;
  saturation: number;
  warmth: number;
  zones: number;
  fps: number;
}

/** A speaker, headset or microphone that Windows lists as active. */
export interface AudioDevice {
  /** Windows' own id: opaque and stable. */
  id: string;
  name: string;
  isDefault: boolean;
}

export type AudioDirection = 'input' | 'output';

/** The capture actions that can be bound to a global shortcut. */
export type CaptureAction = 'fullscreen' | 'area';

export interface CaptureEditResult {
  sessionId: number;
  dataUrl: string;
  width: number;
  height: number;
  crop: EditRect;
}

export interface CaptureHotkeys {
  fullscreen: string;
  area: string;
}

export interface CaptureResult {
  /** Fast preview data URL, ready to drop into an <img src>. */
  dataUrl: string;
  width: number;
  height: number;
}

export interface EditRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ErrorCode =
  | 'failed'
  | 'invalidInput'
  | 'notAllowed'
  | 'notConnected'
  | 'notFound'
  | 'notSaved'
  | 'shortcutUnavailable'
  | 'unsupported';

export interface HotkeyResult {
  action: CaptureAction;
  accelerator: string;
}

/** A light that is plugged in. */
export interface Light {
  id: LightId;
  name: string;
  description: string;
  /** Why Pane can see this light but not control it. */
  disabledReason: string | null;
  /** The last state Pane gave it. */
  state: LightState | null;
}

/**
 * Identifies one light: the key of its driver, then its device if the driver
 * has several, as in `msi` or `dynamic:{device}`. Saved in settings files.
 */
export type LightId = string;

export interface LightPreset {
  name: string;
  targets: LightPresetTarget[];
}

/** What a preset does to one light. */
export interface LightPresetTarget {
  key: LightId;
  r: number;
  g: number;
  b: number;
  brightness: number;
  on: boolean;
}

export interface LightScan {
  lights: Light[];
  /** One text per driver that could not list its lights. */
  problems: string[];
}

export interface LightState {
  r: number;
  g: number;
  b: number;
  brightness: number;
  /**
   * Tracks the last explicit on/off intent. Apply-color counts as `on`;
   * only an explicit "Off" button press sets `on=false` (preserving the
   * last color so the user sees it pre-selected next time).
   */
  on: boolean;
}

/** What Pane can change on a monitor. The gains set the white balance. */
export type MonitorControl =
  'brightness' | 'contrast' | 'redGain' | 'greenGain' | 'blueGain';

/** The state of one control on a monitor. */
export interface MonitorFeature {
  value: number;
  max: number;
  /** False when the monitor doesn't expose this control. */
  supported: boolean;
}

export interface MonitorInfo {
  /** Enumeration index as a string — stable within a session. */
  id: string;
  name: string;
  /**
   * False when the monitor has not answered yet. Its values then mean
   * nothing, and the UI should read again instead of showing them.
   */
  ready: boolean;
  brightness: MonitorFeature;
  contrast: MonitorFeature;
  redGain: MonitorFeature;
  greenGain: MonitorFeature;
  blueGain: MonitorFeature;
}

/**
 * A reusable target, stored as percentages so it applies across monitors with
 * different ranges.
 */
export interface MonitorPreset {
  name: string;
  brightnessPct: number;
  contrastPct: number;
  redGainPct: number;
  greenGainPct: number;
  blueGainPct: number;
}

export interface ProcessMetrics {
  /** OS process ID — cross-reference with Task Manager. */
  pid: number;
  /** Milliseconds since `StartTime` was captured. */
  startupElapsedMs: number;
  /** Physical RAM in the working set (bytes). */
  workingSetBytes: number;
  /** Working set in MB (pre-divided for the frontend). */
  workingSetMb: number;
  /** Virtual address space committed (bytes). */
  virtualMemoryBytes: number;
  /** Virtual memory in MB. */
  virtualMemoryMb: number;
}

export interface StartupResult {
  enabled: boolean;
  detail: string;
}

/** The volume of the default device. */
export interface Volume {
  /** 0..1 */
  volume: number;
  muted: boolean;
}

/** Sent to the UI when the volume changes from anywhere. */
export interface VolumeChange extends Volume {
  direction: AudioDirection;
}

export function getProcessMetrics() {
  return invoke<ProcessMetrics>('get_process_metrics');
}

export function getRunAtStartup() {
  return invoke<boolean>('get_run_at_startup');
}

export function setRunAtStartup(enabled: boolean) {
  return invoke<StartupResult>('set_run_at_startup', { enabled });
}

/** Windows returns from the sleep request only after the PC wakes up. */
export function sleepComputer() {
  return invoke<void>('sleep_computer');
}

export function captureFullscreen() {
  return invoke<CaptureResult>('capture_fullscreen');
}

/** Fetched by the preview window after it opens. */
export function takeLatestCapture() {
  return invoke<CaptureResult | null>('take_latest_capture');
}

/**
 * Full-resolution capture as a PNG data URL, for the enlarged preview. The card
 * uses the cheap downscaled preview; the enlarged view fetches this on demand so
 * it stays crisp when scaled up.
 */
export function takeLatestCaptureFull() {
  return invoke<CaptureResult>('take_latest_capture_full');
}

export function takeLatestCaptureEdit() {
  return invoke<CaptureEditResult>('take_latest_capture_edit');
}

export function commitLatestCaptureEdit(sessionId: number, crop: EditRect) {
  return invoke<void>('commit_latest_capture_edit', { sessionId, crop });
}

export function copyLatestCaptureToClipboard() {
  return invoke<void>('copy_latest_capture_to_clipboard');
}

export function saveLatestCaptureToDesktop() {
  return invoke<string>('save_latest_capture_to_desktop');
}

/**
 * Replace the latest capture with an edited image from the image editor and
 * ask the floating preview to refresh against the new capture state.
 */
export function replaceLatestCaptureWithEdit(dataUrl: string) {
  return invoke<void>('replace_latest_capture_with_edit', { dataUrl });
}

export function listLights() {
  return invoke<LightScan>('list_lights');
}

/** Returns what did not work when the light only partly followed. */
export function setLight(
  id: LightId,
  r: number,
  g: number,
  b: number,
  brightness: number,
) {
  return invoke<string | null>('set_light', { id, r, g, b, brightness });
}

export function turnOffLight(id: LightId) {
  return invoke<void>('turn_off_light', { id });
}

export function getLightPresets() {
  return invoke<LightPreset[]>('get_light_presets');
}

export function saveLightPreset(preset: LightPreset) {
  return invoke<LightPreset[]>('save_light_preset', { preset });
}

export function deleteLightPreset(name: string) {
  return invoke<LightPreset[]>('delete_light_preset', { name });
}

/** Returns one entry per light, with the error if it failed. */
export function applyLightPreset(name: string) {
  return invoke<[LightId, string | null][]>('apply_light_preset', { name });
}

/** Make the DX Light strip follow the colors of the main screen. */
export function startAmbientSync(settings: AmbientSettings) {
  return invoke<void>('start_ambient_sync', { settings });
}

export function stopAmbientSync() {
  return invoke<void>('stop_ambient_sync');
}

/** Change a running loop without restarting it. Does nothing when none runs. */
export function retuneAmbientSync(settings: AmbientSettings) {
  return invoke<void>('retune_ambient_sync', { settings });
}

export function ambientSyncStatus() {
  return invoke<boolean>('ambient_sync_status');
}

/** The persisted screen-sync settings, used to seed the UI sliders on load. */
export function getAmbientSettings() {
  return invoke<AmbientSettings>('get_ambient_settings');
}

/** Save the settings for the next start. Does not change a running loop. */
export function saveAmbientSettings(settings: AmbientSettings) {
  return invoke<void>('save_ambient_settings', { settings });
}

export function prepareCaptureWindows() {
  return invoke<void>('prepare_capture_windows');
}

export function showAreaSelector() {
  return invoke<void>('show_area_selector');
}

export function showCapturePreview() {
  return invoke<void>('show_capture_preview');
}

export function previewReady() {
  return invoke<void>('preview_ready');
}

export function hideCapturePreview() {
  return invoke<void>('hide_capture_preview');
}

/**
 * Hide the enlarged preview. Sync so it runs on the main thread and dismisses
 * without an async-runtime hop — the close should feel instant. Called directly
 * by the zoom window (Space/Escape/close button).
 */
export function hideCaptureZoom() {
  return invoke<void>('hide_capture_zoom');
}

/** Toggle the enlarged preview. The card uses this so Space opens (or closes) it. */
export function toggleCaptureZoom() {
  return invoke<boolean>('toggle_capture_zoom');
}

/**
 * Open the image editor for the latest capture. Reuses the warmed window when
 * present, otherwise builds one, then centers, refreshes, and focuses it.
 */
export function showImageEditor() {
  return invoke<void>('show_image_editor');
}

/** Hide the image editor. Sync so the close feels instant (no async-runtime hop). */
export function hideImageEditor() {
  return invoke<void>('hide_image_editor');
}

export function hideAreaSelector() {
  return invoke<void>('hide_area_selector');
}

export function areaSelectorOrigin() {
  return invoke<[number, number]>('area_selector_origin');
}

export function commitRegionCapture(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return invoke<void>('commit_region_capture', { x, y, width, height });
}

export function toggleCapturePreview() {
  return invoke<boolean>('toggle_capture_preview');
}

export function getCaptureHotkeys() {
  return invoke<CaptureHotkeys>('get_capture_hotkeys');
}

export function setCaptureHotkey(action: CaptureAction, accelerator: string) {
  return invoke<HotkeyResult>('set_capture_hotkey', { action, accelerator });
}

export function clearCaptureHotkey(action: CaptureAction) {
  return invoke<void>('clear_capture_hotkey', { action });
}

export function listMonitors() {
  return invoke<MonitorInfo[]>('list_monitors');
}

export function setMonitor(id: string, control: MonitorControl, value: number) {
  return invoke<void>('set_monitor', { id, control, value });
}

export function getMonitorPresets() {
  return invoke<MonitorPreset[]>('get_monitor_presets');
}

export function saveMonitorPreset(preset: MonitorPreset) {
  return invoke<MonitorPreset[]>('save_monitor_preset', { preset });
}

export function deleteMonitorPreset(name: string) {
  return invoke<MonitorPreset[]>('delete_monitor_preset', { name });
}

export function applyMonitorPreset(name: string) {
  return invoke<MonitorInfo[]>('apply_monitor_preset', { name });
}

export function listAudioDevices(direction: AudioDirection) {
  return invoke<AudioDevice[]>('list_audio_devices', { direction });
}

/** Whether the device plays or records is part of its id. */
export function setDefaultAudioDevice(deviceId: string) {
  return invoke<void>('set_default_audio_device', { deviceId });
}

export function getVolume(direction: AudioDirection) {
  return invoke<Volume>('get_volume', { direction });
}

export function setVolume(direction: AudioDirection, volume: number) {
  return invoke<void>('set_volume', { direction, volume });
}

export function setMute(direction: AudioDirection, muted: boolean) {
  return invoke<void>('set_mute', { direction, muted });
}

export function accentSelect(ch: string) {
  return invoke<void>('accent_select', { ch });
}

export function accentPopupReady() {
  return invoke<void>('accent_popup_ready');
}

export function getAccentPopupEnabled() {
  return invoke<boolean>('get_accent_popup_enabled');
}

export function setAccentPopupEnabled(enabled: boolean) {
  return invoke<void>('set_accent_popup_enabled', { enabled });
}
