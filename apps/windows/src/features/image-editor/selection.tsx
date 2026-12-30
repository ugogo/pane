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
            <ResizeHandle
              key={handle}
              className="image-editor-handle"
              handle={handle}
              isInside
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
        <ResizeHandle
          key={handle}
          className="image-editor-object-handle"
          handle={handle}
          onPointerDown={(event) => onHandle(event, annotation, handle)}
        />
      ))}
    </div>
  );
}

function ResizeHandle({
  handle,
  isInside = false,
  ...props
}: {
  className: string;
  handle: Handle;
  /** Keeps it whole at the edge of the frame. Otherwise it is on the line. */
  isInside?: boolean;
  onPointerDown: (event: PointerEvent) => void;
}) {
  const x = handle.includes('w') ? 0 : handle.includes('e') ? 100 : 50;
  const y = handle.includes('n') ? 0 : handle.includes('s') ? 100 : 50;

  return (
    <span
      {...props}
      data-pos={handle}
      style={{
        left: `${x}%`,
        top: `${y}%`,
        transform: isInside
          ? `translate(-${x}%, -${y}%)`
          : 'translate(-50%, -50%)',
        cursor: `${handle}-resize`,
      }}
    />
  );
}
