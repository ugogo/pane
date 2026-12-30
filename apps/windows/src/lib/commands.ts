// Generated from the Rust source by `pnpm run commands:gen`. Do not edit.

import { invoke } from '@/lib/invoke';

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

/** The size is that of the image: the capture is the crop. */
export interface CaptureEdit {
  sessionId: number;
  url: string;
  width: number;
  height: number;
  crop: CropArea;
}

/** Where captures are saved. */
export interface CaptureFolder {
  path: string;
  isDesktop: boolean;
}

export interface CaptureHotkeys {
  fullscreen: string;
  area: string;
  /** Those whose shortcut does nothing, because another app holds it. */
  inactive: CaptureAction[];
}

/** The size is that of the capture: the image can be smaller. */
export interface CaptureImage {
  id: number;
  url: string;
  width: number;
  height: number;
  /** What did not work, such as copying it. */
  problem: string | null;
}

/** What happens with each new capture. */
export interface CaptureOptions {
  /** Puts it on the clipboard at once. */
  copy: boolean;
  sound: boolean;
}

/** In pixels of the capture. */
export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The page knows the tools and the backgrounds, and ignores a name that it does not. */
export interface EditorSettings {
  tool: string;
  color: string;
  strokeWidth: number;
  padding: number;
  background: string;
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

/** What a light looks like after a change. */
export interface LightChange {
  state: LightState;
  /** What did not work, when the light only partly followed. */
  warning: string | null;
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

/** What a preset did to one light: it has a new state, or an error. */
export interface LightPresetResult {
  id: LightId;
  name: string;
  state: LightState | null;
  error: string | null;
  /** What did not work, when the light only partly followed. */
  warning: string | null;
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
 * different ranges. It leaves a control alone when it has no value for it.
 */
export interface MonitorPreset {
  name: string;
  brightnessPct: number | null;
  contrastPct: number | null;
  redGainPct: number | null;
  greenGainPct: number | null;
  blueGainPct: number | null;
}

/** What applying a preset led to. */
export interface MonitorPresetResult {
  monitors: MonitorInfo[];
  /** The names of the monitors that did not accept every value. */
  refused: string[];
}

export interface Problem {
  text: string;
  /** The last time, in milliseconds since 1970. */
  at: number;
  /** How often it happened. */
  count: number;
}

export interface ProcessMetrics {
  /** OS process ID — cross-reference with Task Manager. */
  pid: number;
  /** `None` until the page is ready. */
  startupMs: number | null;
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

/** What went wrong in the background since Pane started, the latest first. */
export function getRecentProblems() {
  return invoke<Problem[]>('get_recent_problems');
}

export function getRunAtStartup() {
  return invoke<boolean>('get_run_at_startup');
}

export function setRunAtStartup(enabled: boolean) {
  return invoke<StartupResult>('set_run_at_startup', { enabled });
}

/** The page is ready. Shows the window, unless Windows started Pane at sign-in. */
export function mainWindowReady() {
  return invoke<void>('main_window_ready');
}

/** Windows returns from the sleep request only after the PC wakes up. */
export function sleepComputer() {
  return invoke<void>('sleep_computer');
}

/** Fails with the reason when the last capture failed. `None` before the first one. */
export function takeLatestCapture() {
  return invoke<CaptureImage | null>('take_latest_capture');
}

export function takeLatestCaptureFull() {
  return invoke<CaptureImage>('take_latest_capture_full');
}

export function takeLatestCaptureEdit() {
  return invoke<CaptureEdit>('take_latest_capture_edit');
}

/**
 * Only crops, so the user can still change the crop later. Returns the number of
 * the new capture.
 */
export function commitLatestCaptureEdit(sessionId: number, crop: CropArea) {
  return invoke<number>('commit_latest_capture_edit', { sessionId, crop });
}

/** By number, so that a newer capture never takes the place of the one in view. */
export function copyCaptureToClipboard(id: number) {
  return invoke<void>('copy_capture_to_clipboard', { id });
}

export function saveCapture(id: number) {
  return invoke<void>('save_capture', { id });
}

/** Shows the file that was saved last in Explorer. */
export function showSavedCapture() {
  return invoke<void>('show_saved_capture');
}

export function getCaptureOptions() {
  return invoke<CaptureOptions>('get_capture_options');
}

export function setCaptureOptions(options: CaptureOptions) {
  return invoke<CaptureOptions>('set_capture_options', { options });
}

/** How the editor was left. */
export function getEditorSettings() {
  return invoke<EditorSettings>('get_editor_settings');
}

export function saveEditorSettings(settings: EditorSettings) {
  return invoke<void>('save_editor_settings', { settings });
}

export function getCaptureFolder() {
  return invoke<CaptureFolder>('get_capture_folder');
}

/** Lets the user choose a folder. Nothing changes when they cancel. */
export function chooseCaptureFolder() {
  return invoke<CaptureFolder>('choose_capture_folder');
}

export function saveCapturesToDesktop() {
  return invoke<CaptureFolder>('save_captures_to_desktop');
}

/**
 * Replaces the latest capture with this PNG, from the editor. Returns the number
 * of the new capture.
 */
export function replaceLatestCaptureWithEdit(bytes: Uint8Array) {
  return invoke<number>('replace_latest_capture_with_edit', bytes);
}

/**
 * Closes the editor and shows the saved edit in the preview. With a number, that
 * capture is copied first. The editor stays open when this fails.
 */
export function finishEdit(copy: number | null) {
  return invoke<void>('finish_edit', { copy });
}

export function listLights() {
  return invoke<LightScan>('list_lights');
}

export function setLight(
  id: LightId,
  r: number,
  g: number,
  b: number,
  brightness: number,
) {
  return invoke<LightChange>('set_light', { id, r, g, b, brightness });
}

export function turnOffLight(id: LightId) {
  return invoke<LightChange>('turn_off_light', { id });
}

export function getLightPresets() {
  return invoke<LightPreset[]>('get_light_presets');
}

/** Saves the current state of the lights under a name. */
export function saveLightPreset(name: string) {
  return invoke<LightPreset[]>('save_light_preset', { name });
}

export function deleteLightPreset(name: string) {
  return invoke<LightPreset[]>('delete_light_preset', { name });
}

/** Takes back the last deletion or replacement of this preset. */
export function restoreLightPreset(name: string) {
  return invoke<LightPreset[]>('restore_light_preset', { name });
}

export function applyLightPreset(name: string) {
  return invoke<LightPresetResult[]>('apply_light_preset', { name });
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

/** Not on the main thread: it can wait for a write to the strip. */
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

/** Loads the popups in the background, so that the first use of each is fast. */
export function preparePopups() {
  return invoke<void>('prepare_popups');
}

export function captureFullscreen() {
  return invoke<void>('capture_fullscreen');
}

export function showAreaSelector() {
  return invoke<void>('show_area_selector');
}

/** The page has drawn the capture and is about to slide it in. */
export function previewReady() {
  return invoke<void>('preview_ready');
}

export function hideCapturePreview() {
  return invoke<void>('hide_capture_preview');
}

/** Runs on the main thread, without a detour, so that it closes at once. */
export function hideCaptureZoom() {
  return invoke<void>('hide_capture_zoom');
}

/** Whether the enlarged capture is visible now. */
export function toggleCaptureZoom() {
  return invoke<boolean>('toggle_capture_zoom');
}

export function showImageEditor() {
  return invoke<void>('show_image_editor');
}

/** Runs on the main thread, without a detour, so that it closes at once. */
export function hideImageEditor() {
  return invoke<void>('hide_image_editor');
}

export function hideAreaSelector() {
  return invoke<void>('hide_area_selector');
}

export function areaSelectorOrigin() {
  return invoke<[number, number]>('area_selector_origin');
}

/** Takes the picture of the selected area, in physical pixels of the main screen. */
export function commitRegionCapture(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return invoke<void>('commit_region_capture', { x, y, width, height });
}

/** Whether the preview is visible now. Fails when there is no capture yet. */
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

/** Saves the current values under a name. */
export function saveMonitorPreset(name: string) {
  return invoke<MonitorPreset[]>('save_monitor_preset', { name });
}

export function deleteMonitorPreset(name: string) {
  return invoke<MonitorPreset[]>('delete_monitor_preset', { name });
}

/** Takes back the last deletion or replacement of this preset. */
export function restoreMonitorPreset(name: string) {
  return invoke<MonitorPreset[]>('restore_monitor_preset', { name });
}

export function applyMonitorPreset(name: string) {
  return invoke<MonitorPresetResult>('apply_monitor_preset', { name });
}

export function listAudioDevices(direction: AudioDirection) {
  return invoke<AudioDevice[]>('list_audio_devices', { direction });
}

/** Whether the device plays or records is part of its id. */
export function setDefaultAudioDevice(deviceId: string) {
  return invoke<void>('set_default_audio_device', { deviceId });
}

/** The ids of the devices that come first in the lists. */
export function getFavoriteDevices() {
  return invoke<string[]>('get_favorite_devices');
}

export function setFavoriteDevices(ids: string[]) {
  return invoke<string[]>('set_favorite_devices', { ids });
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
