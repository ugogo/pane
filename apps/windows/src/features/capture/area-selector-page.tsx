import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Badge } from '@pickle-ui/react/badge';
import { cn } from '@/lib/cn';
import {
  areaSelectorOrigin,
  commitRegionCapture,
  hideAreaSelector,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { overlayControl } from '@/lib/overlay-control';
import { useTauriEvent } from '@/lib/use-tauri-event';
import { useTransparentPage } from '@/lib/use-transparent-page';

/** A smaller area counts as a click, which cancels. */
const MIN_SIZE = 4;

interface Point {
  x: number;
  y: number;
}

interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

function areaBetween(a: Point, b: Point): Area {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/** The area is in CSS pixels of this window, and Rust wants screen pixels. */
async function captureArea({ left, top, width, height }: Area) {
  const [originX, originY] = await areaSelectorOrigin();
  const scale = window.devicePixelRatio;

  await commitRegionCapture(
    Math.round(originX + left * scale),
    Math.round(originY + top * scale),
    Math.round(width * scale),
    Math.round(height * scale),
  );
}

/** Covers the screen, to draw the area to capture. */
export function AreaSelectorPage() {
  const [drag, setDrag] = useState<{ start: Point; end: Point } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isCapturing = useRef(false);
  const area = drag ? areaBetween(drag.start, drag.end) : null;

  // The window stays open between captures, hidden.
  useTauriEvent('reset-area-selector', () => {
    isCapturing.current = false;
    setDrag(null);
    setError(null);
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') void hideAreaSelector();
    }

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useTransparentPage();

  function onPointerDown(event: PointerEvent) {
    if (isCapturing.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    setDrag({ start, end: start });
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag) return;
    setDrag({ ...drag, end: { x: event.clientX, y: event.clientY } });
  }

  function onPointerUp() {
    if (!area) return;
    setDrag(null);

    if (area.width < MIN_SIZE || area.height < MIN_SIZE) {
      void hideAreaSelector();
      return;
    }

    isCapturing.current = true;
    captureArea(area).catch((e: unknown) => {
      isCapturing.current = false;
      setError(formatAppError(e));
    });
  }

  return (
    <div
      aria-label="Drag to select a capture region"
      className="fixed inset-0 animate-[area-selector-fade-in_140ms_ease-out_both] cursor-crosshair touch-none select-none motion-reduce:animate-none"
      role="application"
      onPointerCancel={() => setDrag(null)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {area ? (
        <div
          className="pointer-events-none absolute border border-ring shadow-[0_0_0_100vmax_var(--app-selection-dim),0_0_0_1px_var(--app-selection-outline)]"
          style={area}
        >
          <Badge
            className={cn(
              'absolute left-0',
              // Above the area, unless that is off the screen.
              area.top < 28 ? 'top-1.5' : '-top-6',
              overlayControl,
            )}
            variant="outline"
          >
            {Math.round(area.width)} x {Math.round(area.height)}
          </Badge>
        </div>
      ) : (
        <div className="pointer-events-none fixed inset-0 bg-[var(--app-selection-dim)]" />
      )}

      <Badge
        className={cn(
          'pointer-events-none absolute left-1/2 -translate-x-1/2',
          area && area.top < 52 ? 'bottom-3' : 'top-3',
          overlayControl,
        )}
        variant="outline"
      >
        Drag to select - Esc to cancel
      </Badge>

      {error ? (
        <Badge
          className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 bg-destructive text-destructive-foreground"
          variant="error"
        >
          {error}
        </Badge>
      ) : null}
    </div>
  );
}
