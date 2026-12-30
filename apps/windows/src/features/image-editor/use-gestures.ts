import { useRef, useState, type PointerEvent, type RefObject } from 'react';
import { annotationAt, type Annotation, type Arrow } from './annotations';
import { dragTo, endDrag, stillClick, type Drag } from './drag';
import {
  selectedAnnotation,
  type Capture,
  type Dispatch,
  type EditorState,
} from './editor-state';
import {
  clampPoint,
  contains,
  fills,
  wholeOf,
  type Handle,
  type Point,
  type Rect,
} from './geometry';
import { useEdgePan } from './use-edge-pan';
import { useSize } from './use-size';
import { useZoom } from './use-zoom';
import { fitScale, offsetFromCrop } from './view';

/** How close to an annotation a click selects it, on the screen. */
const SELECT_MARGIN = 10;

function positionOf(event: PointerEvent): Point {
  return { x: event.clientX, y: event.clientY };
}

/**
 * Turns pointer events into changes to the edit, and decides which part of the
 * capture shows: all of it, or the crop once it is drawn.
 */
export function useGestures(
  { size }: Capture,
  state: EditorState,
  dispatch: Dispatch,
  stage: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  frame: RefObject<HTMLElement | null>,
) {
  const { edit, padding, tool } = state;
  const { annotations, crop } = edit;

  const drag = useRef<Drag | null>(null);
  /** Where the hand tool was last. */
  const hand = useRef<Point | null>(null);
  const [isOverAnnotation, setIsOverAnnotation] = useState(false);

  const [wantsCrop, setWantsCrop] = useState(false);
  /** Holds the view still while a new crop is drawn inside the current one. */
  const [pinned, setPinned] = useState<Rect | null>(null);
  const showsCrop = wantsCrop && !fills(crop, size);
  const viewport = pinned ?? (showsCrop ? crop : wholeOf(size));

  /** From the screen to the capture. */
  function toCapture({ x, y }: Point): Point {
    const box = frame.current?.getBoundingClientRect();
    if (!box?.width) return { x: 0, y: 0 };

    // The box includes the zoom.
    const pixel = viewport.w / box.width;
    return clampPoint(
      {
        x: viewport.x + (x - box.left) * pixel,
        y: viewport.y + (y - box.top) * pixel,
      },
      size,
    );
  }

  function follow(pointer: Point) {
    const { current } = drag;
    if (!current) return;

    const point = toCapture(pointer);
    if (current.type === 'draw-crop') {
      current.isClick = stillClick(current, point);
    }

    const action = dragTo(current, point, size);
    if (action) dispatch(action);
  }

  const edgePan = useEdgePan(stage, frame, (pointer, step) => {
    follow({ x: pointer.x - step.x, y: pointer.y - step.y });
  });

  const stageSize = useSize(stage);
  const zoom = useZoom(stage, stageSize, content);

  const contentSize = {
    width: viewport.w + padding * 2,
    height: viewport.h + padding * 2,
  };
  const fit = stageSize ? fitScale(stageSize, contentSize) : 1;
  const scale = edgePan.active?.scale ?? fit;

  function annotationNear(point: Point) {
    return annotationAt(
      annotations,
      point,
      SELECT_MARGIN / (scale * zoom.zoom),
    );
  }

  /** The frame gets the rest of the events, also outside of it. */
  function start(event: PointerEvent, next: Drag) {
    event.preventDefault();
    event.stopPropagation();
    frame.current?.setPointerCapture(event.pointerId);
    drag.current = next;
  }

  function dragFrom(point: Point): Drag {
    const annotation = annotationNear(point);

    if (annotation) {
      return { type: 'move', annotation, start: point, before: edit };
    }

    if (tool !== 'crop' && tool !== 'pan') {
      const id = crypto.randomUUID();
      return { type: 'draw', id, kind: tool, start: point };
    }

    return !showsCrop && !fills(crop, size) && contains(crop, point)
      ? { type: 'move-crop', start: point, before: edit }
      : { type: 'draw-crop', start: point, before: edit, isClick: true };
  }

  function onPointerDown(event: PointerEvent) {
    if (tool === 'pan') {
      frame.current?.setPointerCapture(event.pointerId);
      hand.current = positionOf(event);
      return;
    }

    const point = toCapture(positionOf(event));
    const next = dragFrom(point);
    start(event, next);

    if (next.type === 'move') {
      dispatch({ type: 'select', id: next.annotation.id });
    }
    if (next.type === 'draw') dispatch({ ...next, point });
    if (next.type === 'draw-crop' && showsCrop) setPinned(crop);
  }

  function onPointerMove(event: PointerEvent) {
    const position = positionOf(event);

    if (hand.current) {
      zoom.panBy(position.x - hand.current.x, position.y - hand.current.y);
      hand.current = position;
      return;
    }

    if (!drag.current) {
      setIsOverAnnotation(Boolean(annotationNear(toCapture(position))));
      return;
    }

    edgePan.track(position);
    follow(position);
  }

  function onPointerEnd() {
    const ended = drag.current;
    drag.current = null;
    hand.current = null;
    if (!ended) return;

    dispatch(endDrag(ended));
    setPinned(null);
    edgePan.stop();

    switch (ended.type) {
      case 'draw-crop':
        // A click goes back to the whole capture.
        showCrop(!ended.isClick);
        break;
      case 'move-crop':
        showCrop(true);
        break;
      case 'resize-crop':
        showCrop(ended.wasZoomed);
        break;
    }
  }

  function showCrop(show: boolean) {
    setWantsCrop(show);
    if (show) zoom.reset();
  }

  function onCropHandle(event: PointerEvent, handle: Handle) {
    start(event, {
      type: 'resize-crop',
      handle,
      before: edit,
      wasZoomed: showsCrop,
    });

    zoom.reset();
    setWantsCrop(false);

    if (showsCrop) {
      edgePan.track(positionOf(event));
      edgePan.start(offsetFromCrop(crop, size, scale), scale);
    }
  }

  function onAnnotationHandle(
    event: PointerEvent,
    annotation: Annotation,
    handle: Handle,
  ) {
    start(event, { type: 'resize', annotation, handle, before: edit });
  }

  function onArrowEnd(event: PointerEvent, arrow: Arrow, end: 'from' | 'to') {
    start(event, { type: 'move-end', arrow, end, before: edit });
  }

  return {
    viewport,
    scale,
    zoom,
    /** Set while the capture is larger than the stage. */
    offset: edgePan.active?.offset ?? null,
    showsCrop: showsCrop && !pinned,
    isOverAnnotation,
    selected: selectedAnnotation(state),
    frameEvents: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onPointerLeave: () => setIsOverAnnotation(false),
    },
    onCropHandle,
    onAnnotationHandle,
    onArrowEnd,
  };
}
