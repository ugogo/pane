import { useEffect, useRef } from 'react';
import { ScanIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Hint } from '@/components/hint';
import { overlayControl } from '@/lib/overlay-control';
import { drawCapture, SHADOW } from './canvas';
import type { Capture, Dispatch, EditorState } from './editor-state';
import { gradientCss } from './gradients';
import { AnnotationSelection, CropSelection } from './selection';
import { useGestures } from './use-gestures';

/** The capture, with what can be dragged on it. */
export function EditorStage({
  capture,
  state,
  dispatch,
}: {
  capture: Capture;
  state: EditorState;
  dispatch: Dispatch;
}) {
  const { image } = capture;
  const { background, draft, edit, padding, tool } = state;
  const { annotations, crop } = edit;

  const stage = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const {
    frameEvents,
    isOverAnnotation,
    offset,
    onAnnotationHandle,
    onArrowEnd,
    onCropHandle,
    scale,
    selected,
    showsCrop,
    viewport,
    zoom,
  } = useGestures(capture, state, dispatch, stage, content, frame);

  useEffect(() => {
    if (!canvas.current) return;
    const drawn = draft ? [...annotations, draft] : annotations;
    drawCapture(canvas.current, image, viewport, drawn);
  }, [annotations, draft, image, viewport]);

  const placement = { viewport, scale };
  const maxSize = offset ? 'none' : undefined;

  return (
    <div
      ref={stage}
      className="absolute inset-0 flex items-center justify-center overflow-hidden p-5"
    >
      <div
        ref={content}
        className="relative max-h-full max-w-full shrink-0"
        style={{
          padding: padding * scale,
          background: padding > 0 ? gradientCss(background) : undefined,
          maxWidth: maxSize,
          maxHeight: maxSize,
          transform: `translate(${zoom.pan.x}px, ${zoom.pan.y}px) scale(${zoom.zoom})`,
          transformOrigin: '0 0',
        }}
      >
        <div
          ref={frame}
          className="image-editor-frame"
          data-tool={tool}
          data-grabbable={isOverAnnotation}
          data-grab={tool === 'pan'}
          style={{
            width: viewport.w * scale,
            height: viewport.h * scale,
            maxWidth: maxSize,
            maxHeight: maxSize,
            transform: offset
              ? `translate(${offset.x}px, ${offset.y}px)`
              : undefined,
            boxShadow: `0 ${SHADOW.y * scale}px ${SHADOW.blur * scale}px ${SHADOW.color}`,
          }}
          {...frameEvents}
        >
          <canvas
            ref={canvas}
            aria-label="Capture annotation canvas"
            className="pointer-events-none block h-full w-full object-fill"
          />
          {crop.w > 0 && crop.h > 0 ? (
            <CropSelection
              crop={crop}
              placement={placement}
              isActive={tool === 'crop'}
              isWholeView={showsCrop}
              onHandle={onCropHandle}
            />
          ) : null}
          {selected ? (
            <AnnotationSelection
              annotation={selected}
              placement={placement}
              onHandle={onAnnotationHandle}
              onArrowEnd={onArrowEnd}
            />
          ) : null}
        </div>
      </div>

      {zoom.zoom !== 1 ? (
        <Hint text="Fit to window">
          <Button
            aria-label="Fit to window"
            className={`absolute top-3 right-3 z-10 ${overlayControl}`}
            size="sm"
            variant="outline"
            onClick={zoom.reset}
          >
            <Button.Icon icon={ScanIcon} />
            {Math.round(zoom.zoom * 100)}%
          </Button>
        </Hint>
      ) : null}
    </div>
  );
}
