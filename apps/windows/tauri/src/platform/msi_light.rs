//! MSI Mystic Light: the ARGB headers of an MSI motherboard, over HID.

use pane_core::lights::{Light, LightDriver, LightId, LightState};
use pane_core::{Error, ErrorCode, Result};

const VID: u16 = 0x0DB0;
const PID: u16 = 0x0076;

pub struct MsiLight;

impl LightDriver for MsiLight {
    fn key(&self) -> &'static str {
        "msi"
    }

    fn name(&self) -> &'static str {
        "MSI lighting"
    }

    fn connected(&self) -> Result<Vec<Light>> {
        let api = hidapi::HidApi::new().map_err(Error::failed)?;

        let light = Light {
            id: LightId::new(self.key()),
            name: "MSI motherboard".into(),
            description: "Mystic Light ARGB headers".into(),
            disabled_reason: None,
            state: None,
        };

        let present = api.device_list().any(is_mystic_light);
        Ok(present.then_some(light).into_iter().collect())
    }

    /// The firmware has no brightness setting, so the color itself is dimmed.
    fn show(&self, _id: &LightId, state: &LightState) -> Result<Option<String>> {
        let level = if state.on {
            state.brightness.clamp(0.0, 1.0)
        } else {
            0.0
        };

        let dim = |channel: u8| (f64::from(channel) * level).round() as u8;
        send_color((dim(state.r), dim(state.g), dim(state.b)))?;
        Ok(None)
    }
}

fn is_mystic_light(device: &hidapi::DeviceInfo) -> bool {
    device.vendor_id() == VID && device.product_id() == PID
}

fn send_color(rgb: (u8, u8, u8)) -> Result<()> {
    // Packet format mirrored from OpenRGB's MSI Mystic Light 761-byte controller.
    // (FeaturePacket_PerLED_761) — report_id 0x51, 240 LEDs, 720 RGB bytes.
    const REPORT_ID: u8 = 0x51;
    const FIXED1: u8 = 0x09;
    const LED_COUNT: u8 = 240;
    const COLORS_LEN: usize = 720;

    fn make_packet(hdr0: u8, hdr1: u8, rgb: (u8, u8, u8)) -> Vec<u8> {
        let mut buf = vec![0u8; 7 + COLORS_LEN];
        buf[0] = REPORT_ID;
        buf[1] = FIXED1;
        buf[2] = hdr0;
        buf[3] = hdr1;
        buf[4] = 0x00;
        buf[5] = 0x00;
        buf[6] = LED_COUNT;

        let (r, g, b) = rgb;
        for i in 0..240usize {
            let base = 7 + i * 3;
            buf[base] = r;
            buf[base + 1] = g;
            buf[base + 2] = b;
        }
        buf
    }

    let api = hidapi::HidApi::new().map_err(Error::failed)?;
    let dev = api
        .device_list()
        .find(|device| is_mystic_light(device))
        .ok_or_else(|| {
            let message = "MSI Mystic Light device not found (0DB0:0076).";
            Error::new(ErrorCode::NotConnected, message)
        })?;

    let handle = api
        .open_path(dev.path())
        .map_err(|e| format!("Failed to open MSI Mystic Light HID path: {e}"))?;

    // Zones used by OpenRGB for PID 0x0076:
    // JAF: hdr0=0x08 hdr1=0x00
    // JARGB1: hdr0=0x04 hdr1=0x00
    // JARGB2: hdr0=0x04 hdr1=0x01
    // JARGB3: hdr0=0x04 hdr1=0x02
    let packets = [
        make_packet(0x08, 0x00, rgb),
        make_packet(0x04, 0x00, rgb),
        make_packet(0x04, 0x01, rgb),
        make_packet(0x04, 0x02, rgb),
    ];

    for p in packets {
        handle
            .send_feature_report(&p)
            .map_err(|e| format!("MSI feature report send failed: {e}"))?;
    }

    Ok(())
}
