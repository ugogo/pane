import { invoke } from '@/lib/invoke';

// ── Instrumentation ──────────────────────────────────────────────────────────

export interface ProcessMetrics {
  /** OS process ID — cross-reference with Task Manager. */
  pid: number;
  /** ms elapsed from Rust main() entry to this IPC call (includes WebView2 init). */
  startupElapsedMs: number;
  /** Physical RAM in the working set, bytes. */
  workingSetBytes: number;
  /** Physical RAM in the working set, MB (pre-divided). */
  workingSetMb: number;
  /** Virtual address space committed, bytes. */
  virtualMemoryBytes: number;
  /** Virtual address space committed, MB. */
  virtualMemoryMb: number;
}

export function getProcessMetrics() {
  return invoke<ProcessMetrics>('get_process_metrics');
}

// ── Core infrastructure ───────────────────────────────────────────────────────

export interface StartupResult {
  enabled: boolean;
  detail: string;
}

export function getRunAtStartup() {
  return invoke<boolean>('get_run_at_startup');
}

export function setRunAtStartup(enabled: boolean) {
  return invoke<StartupResult>('set_run_at_startup', { enabled });
}

export function sleepComputer() {
  return invoke<void>('sleep_computer');
}

// ── Capture ───────────────────────────────────────────────────────────────────

export interface CaptureResult {
  /** PNG, base64-encoded, ready for <img src>. */
  dataUrl: string;
  width: number;
  height: number;
}

export interface CaptureEditResult extends CaptureResult {
  sessionId: number;
  crop: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export function captureFullscreen() {
  return invoke<CaptureResult>('capture_fullscreen');
}

export function captureRegion(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return invoke<CaptureResult>('capture_region', { x, y, width, height });
}

export function takeLatestCapture() {
  return invoke<CaptureResult | null>('take_latest_capture');
}

/** Full-resolution capture for the enlarged preview (crisp when scaled up). */
export function takeLatestCaptureFull() {
  return invoke<CaptureResult>('take_latest_capture_full');
}

/** Full editor source plus the current crop rectangle. */
export function takeLatestCaptureEdit() {
  return invoke<CaptureEditResult>('take_latest_capture_edit');
}

export function commitLatestCaptureEdit(
  sessionId: number,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return invoke<void>('commit_latest_capture_edit', {
    sessionId,
    crop: { x, y, width, height },
  });
}

export function copyLatestCaptureToClipboard() {
  return invoke<void>('copy_latest_capture_to_clipboard');
}

export function saveLatestCaptureToDesktop() {
  return invoke<string>('save_latest_capture_to_desktop');
}

/** Persist an edited (e.g. resized) capture, given a PNG/JPEG data URL. */
export function saveEditedCaptureToDesktop(dataUrl: string) {
  return invoke<string>('save_edited_capture_to_desktop', { dataUrl });
}

/** Replace the latest capture with an edited PNG/JPEG data URL. */
export function replaceLatestCaptureWithEdit(dataUrl: string) {
  return invoke<void>('replace_latest_capture_with_edit', { dataUrl });
}

// ── Window helpers ────────────────────────────────────────────────────────────

export function showAreaSelector() {
  return invoke<void>('show_area_selector');
}

export function prepareCaptureWindows() {
  return invoke<void>('prepare_capture_windows');
}

export function showCapturePreview() {
  return invoke<void>('show_capture_preview');
}

export function previewReady() {
  return invoke<void>('preview_ready');
}

export function hideAreaSelector() {
  return invoke<void>('hide_area_selector');
}

export function hideCapturePreview() {
  return invoke<void>('hide_capture_preview');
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

/** Show the separate enlarged-preview window (controls-free, centered). */
export function showCaptureZoom() {
  return invoke<void>('show_capture_zoom');
}

export function hideCaptureZoom() {
  return invoke<void>('hide_capture_zoom');
}

/** Toggle the enlarged-preview window; resolves to its new visibility. */
export function toggleCaptureZoom() {
  return invoke<boolean>('toggle_capture_zoom');
}

/** Open the image editor window for the latest capture. */
export function showImageEditor() {
  return invoke<void>('show_image_editor');
}

export function hideImageEditor() {
  return invoke<void>('hide_image_editor');
}

// ── Hotkeys ───────────────────────────────────────────────────────────────────

export type CaptureAction = 'fullscreen' | 'area';

export interface HotkeyResult {
  action: string;
  accelerator: string;
}

export interface CaptureHotkeys {
  fullscreen: string;
  area: string;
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

// ── Monitor controls (DDC/CI) ──────────────────────────────────────────────────

/** What Pane can change on a monitor. The gains set the white balance. */
export type MonitorControl =
  'brightness' | 'contrast' | 'redGain' | 'greenGain' | 'blueGain';

export interface MonitorFeature {
  value: number;
  /** The monitor's own maximum, often 100. */
  max: number;
  /** False when the monitor doesn't expose this control. */
  supported: boolean;
}

export type MonitorInfo = Record<MonitorControl, MonitorFeature> & {
  /** Stable while nothing is plugged in or out. */
  id: string;
  name: string;
  /**
   * False when the monitor has not answered yet. Its values then mean nothing:
   * read again instead of showing them.
   */
  ready: boolean;
};

/** Read every control of every monitor. */
export function listMonitors() {
  return invoke<MonitorInfo[]>('list_monitors');
}

export function setMonitor(id: string, control: MonitorControl, value: number) {
  return invoke<void>('set_monitor', { id, control, value });
}

/** A reusable monitor target, stored as percentages (Rust `Preset`). */
export interface MonitorPreset {
  name: string;
  brightnessPct: number;
  contrastPct: number;
  redGainPct: number;
  greenGainPct: number;
  blueGainPct: number;
}

export function getMonitorPresets() {
  return invoke<MonitorPreset[]>('get_monitor_presets');
}

/** Create or overwrite (by name) a preset; returns the updated list. */
export function saveMonitorPreset(preset: MonitorPreset) {
  return invoke<MonitorPreset[]>('save_monitor_preset', { preset });
}

export function deleteMonitorPreset(name: string) {
  return invoke<MonitorPreset[]>('delete_monitor_preset', { name });
}

/** Apply a preset to every capable monitor. */
export function applyMonitorPreset(name: string) {
  return invoke<MonitorInfo[]>('apply_monitor_preset', { name });
}

// ── Lights ───────────────────────────────────────────────────────────────────

export interface LightState {
  r: number;
  g: number;
  b: number;
  /** 0..1 */
  brightness: number;
  /** False means the user explicitly turned the light off (last color kept). */
  on: boolean;
}

export interface Light {
  /** The kind of light, then the device if there can be several: `dynamic:…`. */
  id: string;
  name: string;
  description: string;
  /** Why Pane can see this light but not control it. */
  disabledReason: string | null;
  /** The last state Pane gave it. */
  state: LightState | null;
}

export interface LightScan {
  lights: Light[];
  /** One text per kind of light that could not be listed. */
  problems: string[];
}

export function listLights() {
  return invoke<LightScan>('list_lights');
}

/** Returns what did not work when the light only partly followed. */
export function setLight(
  id: string,
  color: Pick<LightState, 'r' | 'g' | 'b'>,
  brightness: number,
) {
  return invoke<string | null>('set_light', { id, ...color, brightness });
}

export function turnOffLight(id: string) {
  return invoke<void>('turn_off_light', { id });
}

// ── Screen sync ──────────────────────────────────────────────────────────────

/** Start driving the DX Light strip from the primary monitor's on-screen color. */
export function startAmbientSync(
  brightness: number,
  saturation?: number,
  warmth?: number,
  zones?: number,
  fps?: number,
) {
  return invoke<void>('start_ambient_sync', {
    brightness,
    saturation: saturation ?? null,
    warmth: warmth ?? null,
    zones: zones ?? null,
    fps: fps ?? null,
  });
}

export function stopAmbientSync() {
  return invoke<void>('stop_ambient_sync');
}

/** Retune a running sync loop's brightness without restarting it. */
export function setAmbientBrightness(brightness: number) {
  return invoke<void>('set_ambient_brightness', { brightness });
}

/** Retune a running sync loop's saturation boost without restarting it. */
export function setAmbientSaturation(saturation: number) {
  return invoke<void>('set_ambient_saturation', { saturation });
}

/** Retune a running sync loop's white-balance warmth without restarting it. */
export function setAmbientWarmth(warmth: number) {
  return invoke<void>('set_ambient_warmth', { warmth });
}

/** Retune a running sync loop's zone count without restarting it. */
export function setAmbientZones(zones: number) {
  return invoke<void>('set_ambient_zones', { zones });
}

/** Retune a running sync loop's frame rate without restarting it. */
export function setAmbientFps(fps: number) {
  return invoke<void>('set_ambient_fps', { fps });
}

/**
 * Persisted screen-sync tuning, in the loop's internal units: `brightness` and
 * `saturation`/`warmth` are factors (not percentages), `zones`/`fps` are counts.
 */
export interface AmbientSettings {
  brightness: number;
  saturation: number;
  warmth: number;
  zones: number;
  fps: number;
}

/** Persisted screen-sync settings, used to seed the UI on load. */
export function getAmbientSettings() {
  return invoke<AmbientSettings>('get_ambient_settings');
}

/** Persist screen-sync settings so they survive restarts. */
export function saveAmbientSettings(settings: AmbientSettings) {
  return invoke<void>('save_ambient_settings', { settings });
}

export function ambientSyncStatus() {
  return invoke<boolean>('ambient_sync_status');
}

// ── Light presets ────────────────────────────────────────────────────────────

export interface LightPresetTarget {
  key: string;
  r: number;
  g: number;
  b: number;
  brightness: number;
  on: boolean;
}

export interface LightPreset {
  name: string;
  targets: LightPresetTarget[];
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

export function applyLightPreset(name: string) {
  return invoke<Array<[string, string | null]>>('apply_light_preset', { name });
}

// ── Sound ─────────────────────────────────────────────────────────────────────

export type AudioDirection = 'input' | 'output';

export interface AudioDevice {
  /** Opaque Windows id, used to set the default. */
  id: string;
  name: string;
  isDefault: boolean;
}

export interface Volume {
  /** 0..1 */
  volume: number;
  muted: boolean;
}

/** Sent as `audio-volume-changed`, whatever app changed the volume. */
export interface VolumeChange extends Volume {
  direction: AudioDirection;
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

// ── Accent popup ──────────────────────────────────────────────────────────────

export function accentSelect(ch: string) {
  return invoke<void>('accent_select', { ch });
}

export function accentDismiss() {
  return invoke<void>('accent_dismiss');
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
