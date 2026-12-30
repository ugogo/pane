import { clamp, type Point, type Rect, type Size } from './geometry';

/** Everything here is in pixels of the screen, unless a comment says so. */

/** Space that stays free around the capture. */
const STAGE_MARGIN = 20;

/** Within this distance of the edge, a drag moves the capture along. */
const EDGE = 36;
const MIN_SPEED = 1.5;
const MAX_SPEED = 9;

const MAX_ZOOM = 5;
const ZOOM_SPEED = 0.0015;

/** How the user zoomed and moved the capture. */
export interface View {
  zoom: number;
  pan: Point;
}

export const NOT_ZOOMED: View = { zoom: 1, pan: { x: 0, y: 0 } };

/** The scale that fits a size in the stage. It never enlarges. */
export function fitScale(stage: Size, content: Size) {
  const scale = Math.min(
    (stage.width - STAGE_MARGIN * 2) / content.width,
    (stage.height - STAGE_MARGIN * 2) / content.height,
    1,
  );

  return scale > 0 && Number.isFinite(scale) ? scale : 1;
}

export function panBy(
  { zoom, pan }: View,
  dx: number,
  dy: number,
  stage: Size,
): View {
  if (zoom <= 1) return NOT_ZOOMED;

  // Some of the capture always stays in the stage.
  const maxX = (stage.width * (zoom - 1)) / 2 + STAGE_MARGIN * 2;
  const maxY = (stage.height * (zoom - 1)) / 2 + STAGE_MARGIN * 2;

  return {
    zoom,
    pan: {
      x: clamp(pan.x + dx, -maxX, maxX),
      y: clamp(pan.y + dy, -maxY, maxY),
    },
  };
}

/**
 * Zooms and keeps the point under the cursor in place. `cursor` is measured
 * from the corner of the capture without zoom.
 */
export function zoomAt(
  { zoom, pan }: View,
  wheel: number,
  cursor: Point,
  stage: Size,
): View {
  const next = clamp(zoom * Math.exp(-wheel * ZOOM_SPEED), 1, MAX_ZOOM);
  const growth = 1 - next / zoom;

  return panBy(
    { zoom: next, pan },
    (cursor.x - pan.x) * growth,
    (cursor.y - pan.y) * growth,
    stage,
  );
}

/**
 * How far to move the whole capture so that the crop stays where it was when it
 * filled the window. Both are centered, so only their difference counts.
 */
export function offsetFromCrop(crop: Rect, size: Size, scale: number): Point {
  return {
    x: ((size.width - crop.w) / 2 - crop.x) * scale,
    y: ((size.height - crop.h) / 2 - crop.y) * scale,
  };
}

/**
 * One step towards the part of the capture that is out of sight, when the
 * pointer is near the edge of the stage. Null when there is nothing to do.
 */
export function edgePan(
  pointer: Point,
  stage: DOMRect,
  capture: DOMRect,
): Point | null {
  const x = edgeStep(
    pointer.x,
    [stage.left, stage.right],
    [capture.left, capture.right],
  );
  const y = edgeStep(
    pointer.y,
    [stage.top, stage.bottom],
    [capture.top, capture.bottom],
  );

  return x || y ? { x, y } : null;
}

type Range = [start: number, end: number];

function edgeStep(pointer: number, stage: Range, capture: Range) {
  const start = stage[0] + STAGE_MARGIN;
  const end = stage[1] - STAGE_MARGIN;

  if (pointer > end - EDGE && capture[1] > end) {
    return -Math.min(speed(pointer - end + EDGE), capture[1] - end);
  }

  if (pointer < start + EDGE && capture[0] < start) {
    return Math.min(speed(start + EDGE - pointer), start - capture[0]);
  }

  return 0;
}

/** Slow at first, to place the crop precisely. */
function speed(depth: number) {
  return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * clamp(depth / EDGE, 0, 1);
}
