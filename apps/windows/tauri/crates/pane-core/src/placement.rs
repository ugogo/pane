//! Where Pane's popup windows go. Everything is in logical pixels of the main
//! screen, which starts at (0, 0). Only the accents also open on another monitor:
//! see [`Display`].

/// The size of the preview card, which `preview-page.tsx` draws.
const CARD: (f64, f64) = (250.0, 200.0);

/// Room above the card for its shadow and its animations.
const CARD_HEADROOM: f64 = 32.0;

/// Between the card and the left edge, and between the card and the taskbar.
const CARD_MARGIN: f64 = 30.0;

/// The area selector is larger than the screen, so that rounding leaves no
/// uncovered strip at an edge.
const OVERSCAN: f64 = 32.0;

const ACCENT_WIDTH: f64 = 44.0;
const ACCENT_PADDING: f64 = 12.0;
const ACCENTS_HEIGHT: f64 = 52.0;

/// Between the accents and the caret.
const CARET_GAP: f64 = 12.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Placement {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Screen {
    pub width: f64,
    pub height: f64,
    /// The top of the taskbar.
    pub work_bottom: f64,
}

impl Screen {
    pub fn area_selector(&self) -> Placement {
        Placement {
            x: -OVERSCAN,
            y: -OVERSCAN,
            width: self.width + OVERSCAN * 2.0,
            height: self.height + OVERSCAN * 2.0,
        }
    }

    /// The bottom left corner, above the taskbar.
    pub fn capture_preview(&self) -> Placement {
        let (width, card_height) = CARD;
        let height = card_height + CARD_HEADROOM;

        Placement {
            x: CARD_MARGIN,
            y: (self.work_bottom - CARD_MARGIN - height).max(0.0),
            width,
            height,
        }
    }

    /// As large as fits in 85% of the screen with the shape of the capture.
    pub fn capture_zoom(&self, capture: Option<(u32, u32)>) -> Placement {
        let (width, height) = match capture {
            Some((width, height)) if width > 0 && height > 0 => (width.into(), height.into()),
            _ => (self.width, self.height),
        };
        let scale = (self.width / width).min(self.height / height) * 0.85;

        self.centered(width * scale, height * scale)
    }

    pub fn image_editor(&self) -> Placement {
        self.centered(
            (self.width * 0.8).clamp(640.0, 1280.0).min(self.width),
            (self.height * 0.8).clamp(480.0, 900.0).min(self.height),
        )
    }

    /// Above the caret, but always on the screen.
    pub fn accents(&self, caret: (f64, f64), count: usize) -> Placement {
        let (caret_x, caret_y) = caret;
        let width = count.max(1) as f64 * ACCENT_WIDTH + ACCENT_PADDING;

        Placement {
            x: (caret_x - width / 2.0).min(self.width - width).max(0.0),
            y: (caret_y - ACCENTS_HEIGHT - CARET_GAP).max(0.0),
            width,
            height: ACCENTS_HEIGHT,
        }
    }

    fn centered(&self, width: f64, height: f64) -> Placement {
        Placement {
            x: (self.width - width) / 2.0,
            y: (self.height - height) / 2.0,
            width,
            height,
        }
    }
}

/// Where to act as if the caret was, for an app that does not tell: near the bottom
/// of its window, where chats and terminals have it.
pub fn assumed_caret(left: i32, top: i32, right: i32, bottom: i32) -> (i32, i32) {
    (left + (right - left) / 2, bottom - (bottom - top) / 8)
}

/// One of the monitors. Its place is in physical pixels, because each monitor can
/// have its own scale.
#[derive(Clone, Copy, Debug)]
pub struct Display {
    pub origin: (i32, i32),
    pub scale: f64,
    pub screen: Screen,
}

/// A place in physical pixels, on any monitor.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PhysicalPlacement {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl Display {
    /// The caret is in physical pixels too, and lies on this monitor.
    pub fn accents(&self, caret: (i32, i32), count: usize) -> PhysicalPlacement {
        let Self {
            origin: (left, top),
            scale,
            screen,
        } = *self;

        let caret = (
            f64::from(caret.0 - left) / scale,
            f64::from(caret.1 - top) / scale,
        );

        let place = screen.accents(caret, count);

        PhysicalPlacement {
            x: left + (place.x * scale).round() as i32,
            y: top + (place.y * scale).round() as i32,
            width: (place.width * scale).round() as u32,
            height: (place.height * scale).round() as u32,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Screen = Screen {
        width: 2000.0,
        height: 1000.0,
        work_bottom: 960.0,
    };

    #[test]
    fn an_app_that_hides_its_caret_gets_the_accents_near_its_bottom() {
        assert_eq!(assumed_caret(-1000, 100, -200, 900), (-600, 800));
    }

    fn placement(x: f64, y: f64, width: f64, height: f64) -> Placement {
        Placement {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn the_area_selector_covers_the_whole_screen() {
        assert_eq!(
            SCREEN.area_selector(),
            placement(-32.0, -32.0, 2064.0, 1064.0)
        );
    }

    #[test]
    fn the_preview_stands_above_the_taskbar() {
        assert_eq!(
            SCREEN.capture_preview(),
            placement(30.0, 698.0, 250.0, 232.0)
        );
    }

    #[test]
    fn the_zoom_keeps_the_shape_of_the_capture() {
        // The width decides for a wide capture, and the height for a tall one.
        assert_eq!(
            SCREEN.capture_zoom(Some((400, 100))),
            placement(150.0, 287.5, 1700.0, 425.0)
        );
        assert_eq!(
            SCREEN.capture_zoom(Some((100, 100))),
            placement(575.0, 75.0, 850.0, 850.0)
        );
        assert_eq!(
            SCREEN.capture_zoom(None),
            placement(150.0, 75.0, 1700.0, 850.0)
        );
    }

    #[test]
    fn the_editor_fits_on_any_screen() {
        assert_eq!(
            SCREEN.image_editor(),
            placement(360.0, 100.0, 1280.0, 800.0)
        );

        let small = Screen {
            width: 600.0,
            height: 400.0,
            work_bottom: 400.0,
        };
        assert_eq!(small.image_editor(), placement(0.0, 0.0, 600.0, 400.0));
    }

    #[test]
    fn the_accents_stand_above_the_caret() {
        assert_eq!(
            SCREEN.accents((1000.0, 500.0), 7),
            placement(840.0, 436.0, 320.0, 52.0)
        );
    }

    #[test]
    fn the_accents_stay_on_the_screen() {
        assert_eq!(SCREEN.accents((5.0, 10.0), 7).x, 0.0);
        assert_eq!(SCREEN.accents((5.0, 10.0), 7).y, 0.0);
        assert_eq!(SCREEN.accents((1999.0, 500.0), 7).x, 1680.0);
    }

    #[test]
    fn the_accents_open_on_the_monitor_of_the_caret() {
        // 3000 × 1500 physical pixels, to the left of the main screen and higher.
        let left = Display {
            origin: (-3000, -200),
            scale: 1.5,
            screen: SCREEN,
        };

        assert_eq!(
            left.accents((-1500, 550), 7),
            PhysicalPlacement {
                x: -1740,
                y: 454,
                width: 480,
                height: 78,
            }
        );

        // Not on the main screen, however close the caret is.
        assert_eq!(left.accents((-1, 550), 7).x, -480);
        assert_eq!(left.accents((-2999, -190), 7).x, -3000);
        assert_eq!(left.accents((-2999, -190), 7).y, -200);
    }
}
