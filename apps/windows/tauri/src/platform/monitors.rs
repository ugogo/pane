//! Monitor settings over DDC/CI, through the Win32 Monitor Configuration API.
//! Windows has no built-in way to change the brightness of an external monitor.

use ddc::Ddc;
use pane_core::display::{MonitorControl, MonitorDriver, Screen};
use pane_core::{Error, Result};

pub struct DdcMonitors;

impl MonitorDriver for DdcMonitors {
    /// Opens the monitors again each time: a handle cannot move to another
    /// thread, and opening one is quick next to a read or a write.
    fn connected(&self) -> Vec<Box<dyn Screen>> {
        ddc_winapi::Monitor::enumerate()
            .unwrap_or_default()
            .into_iter()
            .map(|monitor| Box::new(DdcScreen(monitor)) as Box<dyn Screen>)
            .collect()
    }
}

struct DdcScreen(ddc_winapi::Monitor);

impl Screen for DdcScreen {
    fn name(&self) -> String {
        self.0.description()
    }

    fn read(&mut self, control: MonitorControl) -> Option<(u16, u16)> {
        let answer = self.0.get_vcp_feature(code(control)).ok()?;
        Some((answer.value(), answer.maximum()))
    }

    fn write(&mut self, control: MonitorControl, value: u16) -> Result<()> {
        self.0
            .set_vcp_feature(code(control), value)
            .map_err(Error::failed)
    }
}

/// The control's number in the DDC/CI standard (its "VCP code").
fn code(control: MonitorControl) -> u8 {
    match control {
        MonitorControl::Brightness => 0x10,
        MonitorControl::Contrast => 0x12,
        MonitorControl::RedGain => 0x16,
        MonitorControl::GreenGain => 0x18,
        MonitorControl::BlueGain => 0x1A,
    }
}
