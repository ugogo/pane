/**
 * Resolves when the image can be drawn without a delay. An `<img>` that shows it
 * needs `crossOrigin="anonymous"` too, or it loads the image again.
 */
export async function loadImage(url: string) {
  const image = new Image();
  // The images of a capture have another origin than the page. A canvas that
  // draws one can only be saved when it was loaded like this.
  image.crossOrigin = 'anonymous';
  image.src = url;

  try {
    await image.decode();
  } catch {
    throw new Error('Unable to load the capture.');
  }

  return image;
}
