import type { Annotation, Arrow } from './annotations';
import type { Edit } from './editor-state';
import type { Point, Rect } from './geometry';
import { GRADIENT_ANGLE, type Gradient } from './gradients';

const HIGHLIGHT_OPACITY = 0.35;

/** The shadow of the capture on its background. */
export const SHADOW = { blur: 32, y: 12, color: 'rgba(15, 23, 42, 0.35)' };

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to load capture image.'));
    image.src = src;
  });
}

/** Draws one part of the capture, with its annotations, at full size. */
export function drawCapture(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  { x, y, w, h }: Rect,
  annotations: Annotation[],
) {
  // Setting the size clears the canvas and is slow, so only do it when needed.
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;

  const context = contextOf(canvas);
  context.clearRect(0, 0, w, h);
  context.drawImage(image, x, y, w, h, 0, 0, w, h);

  context.save();
  context.translate(-x, -y);
  for (const annotation of annotations) drawAnnotation(context, annotation);
  context.restore();
}

/** The edited capture as a PNG, in a data URL. */
export function renderEdit(
  image: HTMLImageElement,
  { crop, annotations }: Edit,
  padding: number,
  background: Gradient,
) {
  const canvas = document.createElement('canvas');
  drawCapture(canvas, image, crop, annotations);

  return padding > 0
    ? withBackground(canvas, padding, background).toDataURL()
    : canvas.toDataURL();
}

function withBackground(
  capture: HTMLCanvasElement,
  padding: number,
  background: Gradient,
) {
  const canvas = document.createElement('canvas');
  canvas.width = capture.width + padding * 2;
  canvas.height = capture.height + padding * 2;

  const context = contextOf(canvas);
  context.fillStyle = gradientFor(context, background);
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.save();
  context.shadowColor = SHADOW.color;
  context.shadowBlur = SHADOW.blur;
  context.shadowOffsetY = SHADOW.y;
  context.fillRect(padding, padding, capture.width, capture.height);
  context.restore();

  context.drawImage(capture, padding, padding);

  return canvas;
}

function contextOf(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to draw the capture.');

  return context;
}

/** The same line as a CSS gradient: through the center, at `GRADIENT_ANGLE`. */
function gradientFor(
  context: CanvasRenderingContext2D,
  { stops }: Gradient,
): CanvasGradient {
  const { width, height } = context.canvas;
  const angle = (GRADIENT_ANGLE * Math.PI) / 180;
  const length =
    Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle));
  const dx = (Math.sin(angle) * length) / 2;
  const dy = (-Math.cos(angle) * length) / 2;

  const gradient = context.createLinearGradient(
    width / 2 - dx,
    height / 2 - dy,
    width / 2 + dx,
    height / 2 + dy,
  );

  stops.forEach((color, index) =>
    gradient.addColorStop(index / (stops.length - 1), color),
  );

  return gradient;
}

function drawAnnotation(
  context: CanvasRenderingContext2D,
  annotation: Annotation,
) {
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = annotation.color;
  context.fillStyle = annotation.color;

  switch (annotation.kind) {
    case 'highlight': {
      const { x, y, w, h } = annotation.rect;
      context.globalAlpha = HIGHLIGHT_OPACITY;
      context.fillRect(x, y, w, h);
      break;
    }

    case 'rect': {
      const { x, y, w, h } = annotation.rect;
      context.lineWidth = annotation.width;
      context.strokeRect(x, y, w, h);
      break;
    }

    case 'pen':
      context.lineWidth = annotation.width;
      drawLine(context, annotation.points);
      context.stroke();
      break;

    case 'arrow':
      context.lineWidth = annotation.width;
      drawArrow(context, annotation);
      break;
  }

  context.restore();
}

function drawArrow(
  context: CanvasRenderingContext2D,
  { from, to, width }: Arrow,
) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const angle = Math.atan2(dy, dx);
  const length = Math.hypot(dx, dy);
  const head = Math.max(18, width * 4.8);

  // The line stops inside the head, so its round end does not show at the tip.
  const shaft = length - head * 0.9;

  if (shaft > 0) {
    const end = {
      x: from.x + (dx / length) * shaft,
      y: from.y + (dy / length) * shaft,
    };
    drawLine(context, [from, end]);
    context.stroke();
  }

  const corner = (turn: number) => ({
    x: to.x - head * Math.cos(angle + turn),
    y: to.y - head * Math.sin(angle + turn),
  });

  drawLine(context, [to, corner(-Math.PI / 6), corner(Math.PI / 6)]);
  context.closePath();
  context.fill();
}

function drawLine(
  context: CanvasRenderingContext2D,
  [start, ...rest]: Point[],
) {
  context.beginPath();
  context.moveTo(start.x, start.y);
  for (const { x, y } of rest) context.lineTo(x, y);
}
