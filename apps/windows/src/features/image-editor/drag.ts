import {
  moveAnnotation,
  moveArrowEnd,
  resizeAnnotation,
  type Annotation,
  type AnnotationKind,
  type Arrow,
} from './annotations';
import type { Edit, EditorAction } from './editor-state';
import {
  moveRect,
  rectBetween,
  resizeRect,
  type Handle,
  type Point,
  type Size,
} from './geometry';

/** A shorter drag with the crop tool counts as a click. */
const CLICK_DISTANCE = 10;

/** `before` is the edit when the drag started: undo goes back to it. */
export type Drag =
  | { type: 'draw-crop'; start: Point; before: Edit; isClick: boolean }
  | { type: 'move-crop'; start: Point; before: Edit }
  | { type: 'resize-crop'; handle: Handle; before: Edit; wasZoomed: boolean }
  | { type: 'draw'; id: string; kind: AnnotationKind; start: Point }
  | { type: 'move'; annotation: Annotation; start: Point; before: Edit }
  | { type: 'resize'; annotation: Annotation; handle: Handle; before: Edit }
  | { type: 'move-end'; arrow: Arrow; end: 'from' | 'to'; before: Edit };

/** What a drag shows once the pointer is at `point`. */
export function dragTo(
  drag: Drag,
  point: Point,
  size: Size,
): EditorAction | null {
  switch (drag.type) {
    case 'draw-crop':
      return drag.isClick
        ? null
        : { type: 'set-crop', crop: rectBetween(drag.start, point, size) };

    case 'move-crop': {
      const { before, start } = drag;
      return {
        type: 'set-crop',
        crop: moveRect(before.crop, start, point, size),
      };
    }

    case 'resize-crop': {
      const { before, handle } = drag;
      return {
        type: 'set-crop',
        crop: resizeRect(before.crop, handle, point, size),
      };
    }

    case 'draw':
      return { ...drag, point };

    case 'move':
      return {
        type: 'set-annotation',
        annotation: moveAnnotation(drag.annotation, drag.start, point, size),
      };

    case 'resize':
      return {
        type: 'set-annotation',
        annotation: resizeAnnotation(drag.annotation, drag.handle, point, size),
      };

    case 'move-end':
      return {
        type: 'set-annotation',
        annotation: moveArrowEnd(drag.arrow, drag.end, point, size),
      };
  }
}

export function endDrag(drag: Drag): EditorAction {
  return drag.type === 'draw'
    ? { type: 'finish-drawing' }
    : { type: 'commit', before: drag.before };
}

/** Once it is a drag, going back to the start does not make it a click again. */
export function stillClick(
  drag: Extract<Drag, { type: 'draw-crop' }>,
  { x, y }: Point,
) {
  const distance = Math.hypot(x - drag.start.x, y - drag.start.y);
  return drag.isClick && distance < CLICK_DISTANCE;
}
