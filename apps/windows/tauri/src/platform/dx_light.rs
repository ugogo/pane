//! DX Light (Robobloq) RGB strip — bias lighting attached behind a monitor.
//!
//! Protocol reverse-engineered from the legacy WinUI app's `DXLight.Core`
//! (`RobobloqProtocol.cs`, `HidDeviceTransport.cs`).
//!
//! USB IDs:
//!   VID 0x1A86 — WCH (CH9102 USB-Serial bridge that Robobloq use as HID)
//!   PID 0xFE07 — DX Light HID-bridged variant (we don't support the 0xFE0C
//!                serial variant on Windows v1)
//!
//! Packet layout: `[0x52, 0x42, total_len, msg_id, action, ...payload, checksum]`
//! where `checksum = (sum of all preceding bytes) mod 256`.
//!
//! On Windows, the device exposes multiple HID interfaces; only `mi_00`
//! accepts protocol writes. We pick the first matching VID/PID entry whose
//! device path contains "mi_00" (case-insensitive), falling back to the
//! first match otherwise.

use std::sync::atomic::{AtomicU8, Ordering};

use hidapi::{HidApi, HidDevice};
use pane_core::screen_sync::{Color, MAX_ZONES};
use pane_core::strip::StripPort;
use pane_core::{Error, ErrorCode, Result};

const VID: u16 = 0x1A86;
const PID: u16 = 0xFE07;

// Robobloq action bytes (subset — only what we need for v1).
const ACTION_SET_SECTION_LED: u8 = 134;
const ACTION_SET_BRIGHTNESS: u8 = 135;
const ACTION_TURN_OFF_LIGHT: u8 = 151;

const MIN_BRIGHTNESS: u8 = 5;
const MAX_BRIGHTNESS: u8 = 255;

const HEADER_LO: u8 = 0x52;
const HEADER_HI: u8 = 0x42;

// Logical lamp addressing space the firmware exposes, independent of the
// physical LED count. Sections are addressed within [SECTION_FIRST, SECTION_LAST].
const SECTION_FIRST: u32 = 1;
const SECTION_LAST: u32 = 254;

// Monotonic 1..=254 message id, wrapping. Matches the legacy stamp behavior
// so any future request/response correlation logic doesn't accidentally
// collide with 0x00 (often reserved) or 0xFF (often sentinel).
static MESSAGE_ID: AtomicU8 = AtomicU8::new(0);

fn next_message_id() -> u8 {
    loop {
        let prev = MESSAGE_ID.load(Ordering::Relaxed);
        let next = if prev >= 254 { 1 } else { prev + 1 };
        if MESSAGE_ID
            .compare_exchange(prev, next, Ordering::Relaxed, Ordering::Relaxed)
            .is_ok()
        {
            return next;
        }
    }
}

fn checksum(bytes: &[u8]) -> u8 {
    (bytes.iter().map(|b| *b as u32).sum::<u32>() % 256) as u8
}

fn build_packet(action: u8, payload: &[u8]) -> Vec<u8> {
    let total_len = (6 + payload.len()) as u8;
    let mut bytes = Vec::with_capacity(total_len as usize);
    bytes.push(HEADER_LO);
    bytes.push(HEADER_HI);
    bytes.push(total_len);
    bytes.push(next_message_id());
    bytes.push(action);
    bytes.extend_from_slice(payload);
    bytes.push(checksum(&bytes));
    bytes
}

/// Build a `SetSectionLed` payload that splits the logical lamp range evenly
/// into one contiguous segment per color, in order (color 0 → first lamps).
/// A single color collapses to the whole-strip segment `[1, r, g, b, 254]`.
fn zones_payload(colors: &[Color]) -> Vec<u8> {
    let n = colors.len().clamp(1, MAX_ZONES) as u32;
    let span = SECTION_LAST - SECTION_FIRST + 1;
    let mut payload = Vec::with_capacity(n as usize * 5);
    for (i, &(r, g, b)) in colors.iter().take(n as usize).enumerate() {
        let i = i as u32;
        let start = SECTION_FIRST + span * i / n;
        let end = SECTION_FIRST + span * (i + 1) / n - 1;
        payload.push(start as u8);
        payload.push(r);
        payload.push(g);
        payload.push(b);
        payload.push(end as u8);
    }
    payload
}

pub fn is_connected() -> Result<bool> {
    let api = HidApi::new().map_err(Error::failed)?;

    let is_connected = api
        .device_list()
        .any(|d| d.vendor_id() == VID && d.product_id() == PID);

    Ok(is_connected)
}

/// An open connection. Looking for the strip is far too slow to do for every frame.
struct DxLight(HidDevice);

/// Open the preferred (mi_00 / first matching) DX Light HID interface.
pub fn open() -> Result<Box<dyn StripPort>> {
    let api = HidApi::new().map_err(Error::failed)?;
    let mut candidate: Option<&hidapi::DeviceInfo> = None;
    let mut preferred: Option<&hidapi::DeviceInfo> = None;
    for d in api.device_list() {
        if d.vendor_id() == VID && d.product_id() == PID {
            if candidate.is_none() {
                candidate = Some(d);
            }
            let path = d.path().to_string_lossy().to_ascii_lowercase();
            if path.contains("mi_00") {
                preferred = Some(d);
                break;
            }
        }
    }
    let dev = preferred.or(candidate).ok_or_else(|| {
        let message = format!("DX Light strip not found ({VID:04X}:{PID:04X}).");
        Error::new(ErrorCode::NotConnected, message)
    })?;
    let device = api
        .open_path(dev.path())
        .map_err(|e| format!("Failed to open DX Light HID path: {e}"))?;

    Ok(Box::new(DxLight(device)))
}

/// Write a protocol packet as HID OUTPUT reports (not feature reports).
/// hidapi's `write` prepends report id 0x00 when the first byte is 0, so we
/// pre-pend it explicitly and let hidapi pass the buffer through unchanged.
fn write_packet(handle: &HidDevice, packet: &[u8]) -> Result<()> {
    // Most Robobloq packets fit comfortably under 64 bytes (their max
    // section payload is ~16 bytes). We pad to 65 (report id + 64) which is
    // the standard HID full-speed interrupt-out report size.
    const REPORT_SIZE: usize = 65;
    let mut buf = vec![0u8; REPORT_SIZE];
    if packet.len() > REPORT_SIZE - 1 {
        return Err(format!(
            "DX Light packet too large for HID report ({} > {} bytes).",
            packet.len(),
            REPORT_SIZE - 1
        )
        .into());
    }
    buf[1..1 + packet.len()].copy_from_slice(packet);
    handle
        .write(&buf)
        .map_err(|e| format!("DX Light write failed: {e}"))?;
    // Per legacy transport, give the device ~2ms to settle between writes.
    std::thread::sleep(std::time::Duration::from_millis(2));
    Ok(())
}

impl StripPort for DxLight {
    /// Its lowest brightness is dim, not dark.
    fn set_brightness(&mut self, brightness: f64) -> Result<()> {
        let range = f64::from(MAX_BRIGHTNESS - MIN_BRIGHTNESS);

        // The firmware takes anything below the minimum for off.
        let level = f64::from(MIN_BRIGHTNESS) + brightness.clamp(0.0, 1.0) * range;

        let packet = build_packet(ACTION_SET_BRIGHTNESS, &[level.round() as u8]);
        write_packet(&self.0, &packet)
    }

    fn set_colors(&mut self, colors: &[Color]) -> Result<()> {
        let packet = build_packet(ACTION_SET_SECTION_LED, &zones_payload(colors));
        write_packet(&self.0, &packet)
    }

    fn turn_off(&mut self) -> Result<()> {
        write_packet(&self.0, &build_packet(ACTION_TURN_OFF_LIGHT, &[]))
    }
}
