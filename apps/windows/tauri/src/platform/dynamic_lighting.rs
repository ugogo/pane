//! Lights that Windows itself manages (Dynamic Lighting, or "LampArray").

use pane_core::lights::{Light, LightDriver, LightId, LightState};
use pane_core::{Error, Result};
use windows::core::HSTRING;
use windows::Devices::Enumeration::DeviceInformation;
use windows::Devices::Lights::Effects::{LampArrayEffectPlaylist, LampArraySolidEffect};
use windows::Devices::Lights::LampArray;
use windows::Devices::Lights::LampPurposes;
use windows::Foundation::TimeSpan;
use windows::UI::Color;

pub struct DynamicLighting;

impl LightDriver for DynamicLighting {
    fn key(&self) -> &'static str {
        "dynamic"
    }

    fn name(&self) -> &'static str {
        "Dynamic Lighting devices"
    }

    fn connected(&self) -> Result<Vec<Light>> {
        let selector = LampArray::GetDeviceSelector().map_err(Error::failed)?;

        let devices = DeviceInformation::FindAllAsyncAqsFilter(&selector)
            .map_err(Error::failed)?
            .join()
            .map_err(Error::failed)?;

        let disabled_reason = disabled_reason();
        let mut lights = Vec::new();

        for device in devices {
            let id = device.Id().map_err(Error::failed)?.to_string();

            lights.push(Light {
                id: LightId::with_device(self.key(), &id),
                name: device.Name().map_err(Error::failed)?.to_string(),
                description: "Windows Dynamic Lighting".into(),
                disabled_reason: disabled_reason.clone(),
                state: None,
            });
        }

        lights.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(lights)
    }

    fn show(&self, id: &LightId, state: &LightState) -> Result<Option<String>> {
        if state.on {
            let color = Color {
                A: 255,
                R: state.r,
                G: state.g,
                B: state.b,
            };

            fill(id.device(), color, state.brightness.clamp(0.0, 1.0))
        } else {
            let black = Color {
                A: 255,
                R: 0,
                G: 0,
                B: 0,
            };

            fill(id.device(), black, 0.0)
        }
    }
}

/// Windows only lets an app with a package identity control these lights.
fn disabled_reason() -> Option<String> {
    match current_package_full_name() {
        Ok(Some(_)) => None,
        Ok(None) => Some("Windows Dynamic Lighting requires a signed packaged Pane build.".into()),
        Err(e) => Some(e.message),
    }
}

#[cfg(windows)]
fn current_package_full_name() -> Result<Option<String>> {
    use windows_sys::Win32::Foundation::APPMODEL_ERROR_NO_PACKAGE;
    use windows_sys::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;

    let mut len = 0u32;
    let first = unsafe { GetCurrentPackageFullName(&mut len, std::ptr::null_mut()) };
    if first == APPMODEL_ERROR_NO_PACKAGE {
        return Ok(None);
    }
    if len == 0 {
        return Err(
            format!("GetCurrentPackageFullName returned {first} with empty length.").into(),
        );
    }

    let mut buf = vec![0u16; len as usize];
    let second = unsafe { GetCurrentPackageFullName(&mut len, buf.as_mut_ptr()) };
    if second != 0 {
        return Err(format!("GetCurrentPackageFullName failed with code {second}.").into());
    }

    let text_len = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
    Ok(Some(String::from_utf16_lossy(&buf[..text_len])))
}

#[cfg(not(windows))]
fn current_package_full_name() -> Result<Option<String>> {
    Ok(None)
}

/// Paint every lamp of the device. Returns the steps that failed, if any.
fn fill(device: &str, color: Color, brightness: f64) -> Result<Option<String>> {
    let lamp_array = LampArray::FromIdAsync(&HSTRING::from(device))
        .map_err(Error::failed)?
        .join()
        .map_err(Error::failed)?;

    if !lamp_array.IsEnabled().map_err(Error::failed)? {
        let _ = lamp_array.SetIsEnabled(true);
    }

    let lamp_count = lamp_array.LampCount().map_err(Error::failed)?;
    let _ = lamp_array.SetBrightnessLevel(brightness);

    let indices: Vec<i32> = if lamp_count > 0 {
        (0..lamp_count).collect()
    } else {
        vec![]
    };

    // Hold the color indefinitely — the effect runs until the app exits or
    // another playlist takes over. i64::MAX ticks ≈ 29,000 years.
    let duration = TimeSpan { Duration: i64::MAX };

    // Try every available path and record which (if any) yielded errors. We do
    // NOT short-circuit on IsAvailable=false because the OS sometimes grants
    // control transiently during the call, and the actual error code is more
    // informative than a pre-flight check.
    let mut failures: Vec<String> = Vec::new();

    let effect_res = LampArraySolidEffect::CreateInstance(&lamp_array, &indices);
    match effect_res {
        Ok(effect) => {
            if let Err(e) = effect.SetColor(color) {
                failures.push(format!("effect.SetColor failed: {e}"));
            }
            if let Err(e) = effect.SetDuration(duration) {
                failures.push(format!("effect.SetDuration failed: {e}"));
            }
            match LampArrayEffectPlaylist::new() {
                Ok(playlist) => {
                    if let Err(e) = playlist.Append(&effect) {
                        failures.push(format!("playlist.Append failed: {e}"));
                    }
                    match playlist.Start() {
                        Ok(_) => {}
                        Err(e) => {
                            failures.push(format!("playlist.Start failed: {e} ({:#x})", e.code().0))
                        }
                    }
                }
                Err(e) => failures.push(format!("Playlist::new failed: {e}")),
            }
        }
        Err(e) => failures.push(format!("SolidEffect::CreateInstance failed: {e}")),
    }

    match lamp_array.SetColor(color) {
        Ok(_) => {}
        Err(e) => failures.push(format!("SetColor failed: {e} ({:#x})", e.code().0)),
    }

    let purposes = LampPurposes::Illumination
        | LampPurposes::Branding
        | LampPurposes::Accent
        | LampPurposes::Status;
    match lamp_array.SetColorsForPurposes(color, purposes) {
        Ok(_) => {}
        Err(e) => failures.push(format!(
            "SetColorsForPurposes failed: {e} ({:#x})",
            e.code().0
        )),
    }

    let is_available = lamp_array.IsAvailable().map_err(Error::failed)?;

    if failures.is_empty() {
        return Ok(None);
    }

    Ok(Some(format!(
        "Some steps failed: {} (available={is_available}, connected={}, lamps={lamp_count})",
        failures.join("; "),
        lamp_array.IsConnected().map_err(Error::failed)?,
    )))
}
