/** Everything here is in pixels of the capture, unless a comment says so. */
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The sides that a handle moves. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function clamp(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

export function clampPoint({ x, y }: Point, size: Size): Point {
  return { x: clamp(x, 0, size.width), y: clamp(y, 0, size.height) };
}

export function wholeOf({ width, height }: Size): Rect {
  return { x: 0, y: 0, w: width, h: height };
}

export function sameRect(a: Rect, b: Rect) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

export function fills(rect: Rect, size: Size) {
  return sameRect(rect, wholeOf(size));
}

export function contains({ x, y, w, h }: Rect, point: Point, margin = 0) {
  return (
    point.x >= x - margin &&
    point.x <= x + w + margin &&
    point.y >= y - margin &&
    point.y <= y + h + margin
  );
}

export function roundRect({ x, y, w, h }: Rect): Rect {
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
  };
}

/** The smallest rectangle around some points, at least one pixel wide. */
export function boundsOf(points: Point[]): Rect {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return {
    x,
    y,
    w: Math.max(1, Math.max(...xs) - x),
    h: Math.max(1, Math.max(...ys) - y),
  };
}

/** The rectangle with these opposite corners. */
export function rectBetween(from: Point, to: Point, size: Size): Rect {
  const a = clampPoint(from, size);
  const b = clampPoint(to, size);

  return roundRect({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  });
}

/** Keeps a rectangle inside the capture and at least one pixel wide. */
export function clampRect(rect: Rect, size: Size): Rect {
  const { x, y } = clampPoint(rect, size);

  return roundRect({
    x,
    y,
    w: clamp(rect.w, 1, size.width - x),
    h: clamp(rect.h, 1, size.height - y),
  });
}

export function moveRect(rect: Rect, from: Point, to: Point, size: Size) {
  return roundRect({
    ...rect,
    x: clamp(rect.x + to.x - from.x, 0, size.width - rect.w),
    y: clamp(rect.y + to.y - from.y, 0, size.height - rect.h),
  });
}

/** Dragging a side past the opposite one turns the rectangle over. */
export function resizeRect(
  { x, y, w, h }: Rect,
  handle: Handle,
  point: Point,
  size: Size,
) {
  return rectBetween(
    {
      x: handle.includes('w') ? point.x : x,
      y: handle.includes('n') ? point.y : y,
    },
    {
      x: handle.includes('e') ? point.x : x + w,
      y: handle.includes('s') ? point.y : y + h,
    },
    size,
  );
}
