//! A capture of the screen, and the images of it that the windows show.

use std::io::Cursor;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use image::imageops::{self, FilterType};
use image::{GenericImageView, ImageFormat, RgbaImage, SubImage};
use serde::{Deserialize, Serialize};

use crate::{Error, ErrorCode, Result};

/// The longest side of each image, in pixels.
/// The card is 250 pixels wide, and up to twice that on a sharp screen.
const CARD_SIZE: u32 = 500;
const ZOOM_SIZE: u32 = 2560;

/// In pixels of the capture.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
pub struct CropArea {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

/// What happens with each new capture.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct CaptureOptions {
    /// Puts it on the clipboard at once.
    pub copy: bool,
    pub sound: bool,
}

impl Default for CaptureOptions {
    fn default() -> Self {
        Self {
            copy: true,
            sound: true,
        }
    }
}

/// An image that a window shows, made when it is first needed.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum View {
    /// Small, for the preview.
    Card,
    /// Large enough to fill a screen.
    Zoom,
    /// Everything there is to edit, also outside the crop.
    Editor,
}

/// The picture never changes: a crop or an edit makes a new capture.
pub struct Capture {
    id: u64,
    original: Arc<Original>,
    crop: CropArea,
    zoom: OnceLock<Result<Vec<u8>>>,
}

/// What the editor starts from. Every crop of it shares it.
struct Original {
    image: RgbaImage,
    png: OnceLock<Result<Vec<u8>>>,
}

/// A number that nothing else has had since Pane started.
fn next_id() -> u64 {
    static LAST: AtomicU64 = AtomicU64::new(0);

    LAST.fetch_add(1, Ordering::Relaxed) + 1
}

impl Capture {
    pub fn new(mut image: RgbaImage) -> Self {
        // Windows leaves the opacity undefined when it copies the screen.
        for pixel in image.pixels_mut() {
            pixel.0[3] = 255;
        }

        let (width, height) = image.dimensions();
        let crop = CropArea {
            x: 0,
            y: 0,
            width,
            height,
        };
        let png = OnceLock::new();

        Self::of(Arc::new(Original { image, png }), crop)
    }

    pub fn from_png(png: &[u8]) -> Result<Self> {
        let image = image::load_from_memory_with_format(png, ImageFormat::Png)
            .map_err(|error| Error::new(ErrorCode::InvalidInput, error.to_string()))?;

        Ok(Self::new(image.into_rgba8()))
    }

    /// Another crop of the same picture, which can still be undone.
    pub fn with_crop(&self, crop: CropArea) -> Result<Self> {
        let CropArea {
            x,
            y,
            width,
            height,
        } = crop;
        let crop = within(self.original.image.dimensions(), x, y, width, height)?;

        Ok(Self::of(self.original.clone(), crop))
    }

    fn of(original: Arc<Original>, crop: CropArea) -> Self {
        Self {
            id: next_id(),
            original,
            crop,
            zoom: OnceLock::new(),
        }
    }

    pub fn id(&self) -> u64 {
        self.id
    }

    pub fn size(&self) -> (u32, u32) {
        (self.crop.width, self.crop.height)
    }

    pub fn crop(&self) -> CropArea {
        self.crop
    }

    pub fn original_size(&self) -> (u32, u32) {
        self.original.image.dimensions()
    }

    pub fn pixels(&self) -> RgbaImage {
        cut(&self.original.image, self.crop)
    }

    /// The capture at full size, as a PNG.
    pub fn png(&self) -> Result<Vec<u8>> {
        encode(&self.pixels())
    }

    /// The image as a PNG. The second caller of a slow one waits for the first.
    pub fn view(&self, view: View) -> Result<Vec<u8>> {
        match view {
            // Quicker than the scaling below, and smooth enough for a small image.
            View::Card => encode(&self.scaled(CARD_SIZE, |part, width, height| {
                imageops::thumbnail(&**part, width, height)
            })),
            // Keeps text readable, at a fraction of the time of the best scaling.
            View::Zoom => self
                .zoom
                .get_or_init(|| {
                    encode(&self.scaled(ZOOM_SIZE, |part, width, height| {
                        imageops::resize(&**part, width, height, FilterType::Triangle)
                    }))
                })
                .clone(),
            View::Editor => self
                .original
                .png
                .get_or_init(|| encode(&self.original.image))
                .clone(),
        }
    }

    fn scaled(
        &self,
        longest_side: u32,
        resize: impl Fn(&SubImage<&RgbaImage>, u32, u32) -> RgbaImage,
    ) -> RgbaImage {
        let (width, height) = self.scaled_size(longest_side);

        if (width, height) == self.size() {
            return self.pixels();
        }

        let crop = self.crop;
        let image = &self.original.image;
        let part = image.view(crop.x, crop.y, crop.width, crop.height);

        resize(&part, width, height)
    }

    /// Never larger than the capture.
    fn scaled_size(&self, longest_side: u32) -> (u32, u32) {
        let (width, height) = self.size();
        let scale = (f64::from(longest_side) / f64::from(width.max(height))).min(1.0);
        let scaled = |side: u32| ((f64::from(side) * scale).round() as u32).max(1);

        (scaled(width), scaled(height))
    }
}

/// The captures that a window may still ask for.
#[derive(Default)]
pub struct Captures(Mutex<Kept>);

#[derive(Default)]
struct Kept {
    latest: Option<Arc<Capture>>,
    /// What the editor has open, which a new capture does not replace.
    editing: Option<(u64, Arc<Capture>)>,
}

impl Captures {
    pub const fn new() -> Self {
        Self(Mutex::new(Kept {
            latest: None,
            editing: None,
        }))
    }

    /// `capture` is the latest one from now on.
    pub fn keep(&self, capture: Capture) -> Arc<Capture> {
        let capture = Arc::new(capture);
        self.0.lock().unwrap().latest = Some(capture.clone());
        capture
    }

    pub fn latest(&self) -> Result<Arc<Capture>> {
        self.0.lock().unwrap().latest.clone().ok_or_else(missing)
    }

    pub fn find(&self, id: u64) -> Result<Arc<Capture>> {
        let kept = self.0.lock().unwrap();
        let editing = kept.editing.as_ref().map(|(_, capture)| capture);

        kept.latest
            .iter()
            .chain(editing)
            .find(|capture| capture.id() == id)
            .cloned()
            .ok_or_else(missing)
    }

    /// Opens the latest capture in the editor. Returns the number of the session.
    pub fn edit(&self) -> Result<(u64, Arc<Capture>)> {
        let mut kept = self.0.lock().unwrap();
        let capture = kept.latest.clone().ok_or_else(missing)?;
        let session = next_id();

        kept.editing = Some((session, capture.clone()));
        Ok((session, capture))
    }

    /// What the editor opened, unless it has opened something else since.
    pub fn edited(&self, session: u64) -> Result<Arc<Capture>> {
        match &self.0.lock().unwrap().editing {
            Some((current, capture)) if *current == session => Ok(capture.clone()),
            _ => Err(missing()),
        }
    }
}

fn missing() -> Error {
    Error::new(ErrorCode::NotFound, "This capture is no longer available.")
}

/// The part of `image` in this area, which may start or end outside the image.
pub fn cut_area(image: &RgbaImage, x: i32, y: i32, width: u32, height: u32) -> Result<RgbaImage> {
    within(image.dimensions(), x, y, width, height).map(|area| cut(image, area))
}

fn within(
    size: (u32, u32),
    x: impl Into<i64>,
    y: impl Into<i64>,
    width: u32,
    height: u32,
) -> Result<CropArea> {
    let (x, width) = overlap(x.into(), width, size.0);
    let (y, height) = overlap(y.into(), height, size.1);

    if width == 0 || height == 0 {
        return Err(Error::new(
            ErrorCode::InvalidInput,
            "There is nothing to capture in this area.",
        ));
    }

    Ok(CropArea {
        x,
        y,
        width,
        height,
    })
}

/// The start and the length of what lies between 0 and `limit`.
fn overlap(start: i64, length: u32, limit: u32) -> (u32, u32) {
    let limit = i64::from(limit);
    let end = (start + i64::from(length)).clamp(0, limit);
    let start = start.clamp(0, limit);

    // Both are between 0 and `limit`, which is a `u32`.
    (start as u32, (end - start) as u32)
}

fn cut(image: &RgbaImage, area: CropArea) -> RgbaImage {
    imageops::crop_imm(image, area.x, area.y, area.width, area.height).to_image()
}

/// `image` compresses a PNG fast unless asked otherwise.
fn encode(image: &RgbaImage) -> Result<Vec<u8>> {
    let mut png = Vec::new();

    image
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .map_err(Error::failed)?;

    Ok(png)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    /// Every pixel holds its own position. Smaller than 256 on each side.
    fn picture(width: u32, height: u32) -> RgbaImage {
        RgbaImage::from_fn(width, height, |x, y| Rgba([x as u8, y as u8, 0, 0]))
    }

    fn area(x: u32, y: u32, width: u32, height: u32) -> CropArea {
        CropArea {
            x,
            y,
            width,
            height,
        }
    }

    fn decode(png: &[u8]) -> RgbaImage {
        image::load_from_memory(png).unwrap().into_rgba8()
    }

    #[test]
    fn a_capture_is_opaque() {
        let capture = Capture::new(picture(4, 3));

        assert_eq!(capture.size(), (4, 3));
        assert_eq!(capture.crop(), area(0, 0, 4, 3));
        assert_eq!(capture.pixels().get_pixel(3, 2), &Rgba([3, 2, 0, 255]));
    }

    #[test]
    fn a_crop_keeps_the_original_for_the_editor() {
        let capture = Capture::new(picture(100, 80));
        let cropped = capture.with_crop(area(10, 20, 30, 40)).unwrap();

        assert_ne!(cropped.id(), capture.id());
        assert_eq!(cropped.size(), (30, 40));
        assert_eq!(cropped.original_size(), (100, 80));
        assert_eq!(cropped.pixels().get_pixel(0, 0), &Rgba([10, 20, 0, 255]));
        assert_eq!(
            decode(&cropped.view(View::Editor).unwrap()).dimensions(),
            (100, 80)
        );

        let wider = cropped.with_crop(area(0, 0, 100, 80)).unwrap();
        assert_eq!(wider.pixels(), capture.pixels());
    }

    #[test]
    fn a_crop_ends_at_the_edge() {
        let capture = Capture::new(picture(100, 80));
        let cropped = capture.with_crop(area(90, 70, 50, 50)).unwrap();

        assert_eq!(cropped.crop(), area(90, 70, 10, 10));
        assert!(capture.with_crop(area(100, 0, 5, 5)).is_err());
        assert!(capture.with_crop(area(0, 0, 0, 5)).is_err());
        assert!(capture.with_crop(area(u32::MAX, 0, u32::MAX, 5)).is_err());
    }

    /// The area selector is larger than the screen.
    #[test]
    fn an_area_may_start_outside_the_screen() {
        let part = cut_area(&picture(100, 80), -10, -5, 30, 20).unwrap();

        assert_eq!(part.dimensions(), (20, 15));
        assert_eq!(part.get_pixel(0, 0), &Rgba([0, 0, 0, 0]));
        assert!(cut_area(&picture(100, 80), -10, 0, 10, 10).is_err());
    }

    #[test]
    fn the_images_are_no_larger_than_needed() {
        let capture = Capture::new(RgbaImage::new(5120, 100));
        let size = |view| decode(&capture.view(view).unwrap()).dimensions();

        assert_eq!(size(View::Card), (500, 10));
        assert_eq!(size(View::Zoom), (2560, 50));

        let small = Capture::new(picture(100, 80));
        assert_eq!(decode(&small.view(View::Card).unwrap()), small.pixels());
    }

    #[test]
    fn the_images_show_the_crop() {
        let image = RgbaImage::from_fn(2000, 1000, |x, _| {
            Rgba([if x < 1000 { 0 } else { 200 }, 0, 0, 0])
        });
        let right = Capture::new(image)
            .with_crop(area(1000, 0, 1000, 1000))
            .unwrap();
        let card = decode(&right.view(View::Card).unwrap());

        assert_eq!(card.dimensions(), (500, 500));
        assert!(card.pixels().all(|pixel| pixel.0[0] == 200));
    }

    #[test]
    fn a_new_capture_does_not_replace_the_one_in_the_editor() {
        let captures = Captures::new();
        assert!(captures.latest().is_err());
        assert!(captures.edit().is_err());

        let first = captures.keep(Capture::new(picture(4, 4)));
        let (session, _) = captures.edit().unwrap();
        let second = captures.keep(Capture::new(picture(8, 8)));

        assert_eq!(captures.latest().unwrap().id(), second.id());
        assert_eq!(captures.edited(session).unwrap().id(), first.id());
        assert!(captures.find(first.id()).is_ok());

        let (next_session, _) = captures.edit().unwrap();
        assert!(captures.edited(session).is_err());
        assert_eq!(captures.edited(next_session).unwrap().id(), second.id());
        assert!(captures.find(first.id()).is_err());
    }

    #[test]
    fn an_edited_image_replaces_the_capture() {
        let png = Capture::new(picture(20, 10)).png().unwrap();
        let edited = Capture::from_png(&png).unwrap();

        assert_eq!(edited.size(), (20, 10));
        assert_eq!(edited.original_size(), (20, 10));

        let error = Capture::from_png(b"not an image").err().unwrap();
        assert_eq!(error.code, ErrorCode::InvalidInput);
    }
}
