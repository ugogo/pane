use std::sync::LazyLock;

use pane_core::lights::{Light, LightDriver, LightId, LightState};
use pane_core::strip::Strip;
use pane_core::Result;

use crate::platform::dx_light;

/// The strip behind the monitor. Nothing else may write to it.
pub fn strip() -> &'static Strip {
    static STRIP: LazyLock<Strip> = LazyLock::new(|| Strip::new(Box::new(dx_light::open)));

    &STRIP
}

pub fn is_connected() -> bool {
    dx_light::is_connected().unwrap_or(false)
}

/// The strip as one of the lights on the Lights page.
pub struct StripLight;

impl LightDriver for StripLight {
    fn key(&self) -> &'static str {
        "dxlight"
    }

    fn name(&self) -> &'static str {
        "DX Light"
    }

    fn connected(&self) -> Result<Vec<Light>> {
        let light = Light {
            id: LightId::new(self.key()),
            name: "DX Light strip".into(),
            description: "Robobloq monitor bias strip".into(),
            disabled_reason: None,
            state: None,
        };

        Ok(dx_light::is_connected()?
            .then_some(light)
            .into_iter()
            .collect())
    }

    fn show(&self, _id: &LightId, state: &LightState) -> Result<Option<String>> {
        strip().show(state)
    }

    fn glows_at_zero(&self) -> bool {
        true
    }
}
