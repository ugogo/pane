import {
  boundsOf,
  clamp,
  clampPoint,
  contains,
  rectBetween,
  resizeRect,
  roundRect,
  type Handle,
  type Point,
  type Rect,
  type Size,
} from './geometry';

interface Base {
  id: string;
  color: string;
}

export interface Arrow extends Base {
  kind: 'arrow';
  from: Point;
  to: Point;
  width: number;
}

export type Annotation =
  | Arrow
  | (Base & { kind: 'pen'; points: Point[]; width: number })
  | (Base & { kind: 'rect'; rect: Rect; width: number })
  | (Base & { kind: 'highlight'; rect: Rect });

export type AnnotationKind = Annotation['kind'];

export function boundsOfAnnotation(annotation: Annotation): Rect {
  switch (annotation.kind) {
    case 'arrow':
      return boundsOf([annotation.from, annotation.to]);
    case 'pen':
      return boundsOf(annotation.points);
    default:
      return annotation.rect;
  }
}

/** The one on top at this point. */
export function annotationAt(
  annotations: Annotation[],
  point: Point,
  margin: number,
) {
  return annotations.findLast((annotation) =>
    contains(boundsOfAnnotation(annotation), point, margin),
  );
}

/** A drawing that goes from `start` to `point`. A pen adds to `previous`. */
export function draw(
  kind: AnnotationKind,
  { color, id, width }: Base & { width: number },
  start: Point,
  point: Point,
  size: Size,
  previous: Annotation | null,
): Annotation {
  switch (kind) {
    case 'arrow':
      return { id, kind, color, width, from: start, to: point };
    case 'pen': {
      const points = previous?.kind === 'pen' ? previous.points : [start];
      return { id, kind, color, width, points: [...points, point] };
    }
    case 'rect':
      return { id, kind, color, width, rect: rectBetween(start, point, size) };
    case 'highlight':
      return { id, kind, color, rect: rectBetween(start, point, size) };
  }
}

/** False for what a click leaves behind. */
export function isVisible(annotation: Annotation) {
  switch (annotation.kind) {
    case 'arrow': {
      const { from, to } = annotation;
      return Math.abs(to.x - from.x) > 2 || Math.abs(to.y - from.y) > 2;
    }
    case 'pen':
      return annotation.points.length > 2;
    default:
      return annotation.rect.w > 2 && annotation.rect.h > 2;
  }
}

export function moveAnnotation(
  annotation: Annotation,
  from: Point,
  to: Point,
  size: Size,
): Annotation {
  const { x, y, w, h } = boundsOfAnnotation(annotation);
  const dx = clamp(to.x - from.x, -x, size.width - x - w);
  const dy = clamp(to.y - from.y, -y, size.height - y - h);

  if (annotation.kind === 'arrow' || annotation.kind === 'pen') {
    return movePoints(annotation, (p) => ({ x: p.x + dx, y: p.y + dy }));
  }

  const { rect } = annotation;
  return {
    ...annotation,
    rect: roundRect({ ...rect, x: rect.x + dx, y: rect.y + dy }),
  };
}

export function resizeAnnotation(
  annotation: Annotation,
  handle: Handle,
  point: Point,
  size: Size,
): Annotation {
  const before = boundsOfAnnotation(annotation);
  const after = resizeRect(before, handle, point, size);

  if (annotation.kind === 'arrow' || annotation.kind === 'pen') {
    return movePoints(annotation, ({ x, y }) => ({
      x: after.x + ((x - before.x) / before.w) * after.w,
      y: after.y + ((y - before.y) / before.h) * after.h,
    }));
  }

  return { ...annotation, rect: after };
}

export function moveArrowEnd(
  arrow: Arrow,
  end: 'from' | 'to',
  point: Point,
  size: Size,
): Arrow {
  return { ...arrow, [end]: clampPoint(point, size) };
}

function movePoints(
  annotation: Extract<Annotation, { kind: 'arrow' | 'pen' }>,
  move: (point: Point) => Point,
): Annotation {
  return annotation.kind === 'arrow'
    ? { ...annotation, from: move(annotation.from), to: move(annotation.to) }
    : { ...annotation, points: annotation.points.map(move) };
}
