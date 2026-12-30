use std::fmt;

use serde::{Deserialize, Serialize};

/// Identifies one light: the key of its driver, then its device if the driver
/// has several, as in `msi` or `dynamic:{device}`. Saved in settings files.
#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct LightId(String);

impl LightId {
    pub fn new(driver: &str) -> Self {
        Self(driver.into())
    }

    pub fn with_device(driver: &str, device: &str) -> Self {
        Self(format!("{driver}:{device}"))
    }

    pub fn trimmed(&self) -> Self {
        Self(self.0.trim().into())
    }

    pub fn driver(&self) -> &str {
        self.0.split_once(':').map_or(&self.0, |(driver, _)| driver)
    }

    /// The device within the driver, or an empty text.
    pub fn device(&self) -> &str {
        self.0.split_once(':').map_or("", |(_, device)| device)
    }
}

impl fmt::Display for LightId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_the_driver_from_the_device() {
        let single = LightId::new("msi");
        assert_eq!((single.driver(), single.device()), ("msi", ""));

        // Windows device ids can contain a colon themselves.
        let one_of_many = LightId::with_device("dynamic", r"\\?\HID:1");
        assert_eq!(one_of_many.driver(), "dynamic");
        assert_eq!(one_of_many.device(), r"\\?\HID:1");
        assert_eq!(one_of_many.to_string(), r"dynamic:\\?\HID:1");
    }
}
