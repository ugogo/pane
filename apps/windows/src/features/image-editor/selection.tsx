import type { PointerEvent } from 'react';
import { boundsOfAnnotation, type Annotation, type Arrow } from './annotations';
import { HANDLES, type Handle, type Point, type Rect } from './geometry';

/** Where something in the capture is on the screen, inside the frame. */
interface Placement {
  viewport: Rect;
  scale: number;
}

function place({ x, y }: Point, { viewport, scale }: Placement) {
  return { left: (x - viewport.x) * scale, top: (y - viewport.y) * scale };
}

function placeRect(rect: Rect, placement: Placement) {
  const { scale } = placement;

  return {
    ...place(rect, placement),
    width: rect.w * scale,
    height: rect.h * scale,
  };
}

export function CropSelection({
  crop,
  placement,
  isActive,
  isWholeView,
  onHandle,
}: {
  crop: Rect;
  placement: Placement;
  /** The crop tool is on. */
  isActive: boolean;
  /** There is nothing around the crop to dim. */
  isWholeView: boolean;
  onHandle: (event: PointerEvent, handle: Handle) => void;
}) {
  return (
    <div
      className="image-editor-selection"
      data-active={isActive}
      data-preview={isWholeView}
      style={placeRect(crop, placement)}
    >
      {isActive
        ? HANDLES.map((handle) => (
            <span
              key={handle}
              className="image-editor-handle"
              data-pos={handle}
              onPointerDown={(event) => onHandle(event, handle)}
            />
          ))
        : null}
    </div>
  );
}

export function AnnotationSelection({
  annotation,
  placement,
  onHandle,
  onArrowEnd,
}: {
  annotation: Annotation;
  placement: Placement;
  onHandle: (
    event: PointerEvent,
    annotation: Annotation,
    handle: Handle,
  ) => void;
  onArrowEnd: (event: PointerEvent, arrow: Arrow, end: 'from' | 'to') => void;
}) {
  if (annotation.kind === 'arrow') {
    return (['from', 'to'] as const).map((end) => (
      <span
        key={end}
        className="image-editor-arrow-point"
        data-point={end}
        style={place(annotation[end], placement)}
        onPointerDown={(event) => onArrowEnd(event, annotation, end)}
      />
    ));
  }

  return (
    <div
      className="image-editor-object-selection"
      style={placeRect(boundsOfAnnotation(annotation), placement)}
    >
      {HANDLES.map((handle) => (
        <span
          key={handle}
          className="image-editor-object-handle"
          data-pos={handle}
          onPointerDown={(event) => onHandle(event, annotation, handle)}
        />
      ))}
    </div>
  );
}
