import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import type { Size } from './geometry';
import { NOT_ZOOMED, panBy, zoomAt } from './view';

/** Zooms with Ctrl and the wheel, and moves the zoomed capture. */
export function useZoom(
  stage: RefObject<HTMLElement | null>,
  stageSize: Size | null,
  content: RefObject<HTMLElement | null>,
) {
  const [view, setView] = useState(NOT_ZOOMED);

  function pan(dx: number, dy: number) {
    if (stageSize) setView((current) => panBy(current, dx, dy, stageSize));
  }

  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!stageSize || !content.current) return;

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const { left, top } = content.current.getBoundingClientRect();
      const cursor = {
        x: event.clientX - left + view.pan.x,
        y: event.clientY - top + view.pan.y,
      };
      setView((current) => zoomAt(current, event.deltaY, cursor, stageSize));
    } else if (view.zoom > 1) {
      event.preventDefault();
      pan(-event.deltaX, -event.deltaY);
    }
  });

  useEffect(() => {
    const element = stage.current;
    if (!element) return;

    // React listens passively, and then `preventDefault` does nothing.
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener('wheel', listener, { passive: false });

    return () => element.removeEventListener('wheel', listener);
  }, [stage]);

  return { ...view, panBy: pan, reset: () => setView(NOT_ZOOMED) };
}
