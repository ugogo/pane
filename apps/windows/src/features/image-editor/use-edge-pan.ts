import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Point } from './geometry';
import { edgePan } from './view';

/**
 * Resizing a crop that fills the window needs the capture around it. This keeps
 * the scale and moves the capture while the pointer stays near the edge.
 */
export function useEdgePan(
  stage: RefObject<HTMLElement | null>,
  frame: RefObject<HTMLElement | null>,
  /** The capture moved this far below the pointer. */
  onMove: (pointer: Point, step: Point) => void,
) {
  const [active, setActive] = useState<{ offset: Point; scale: number } | null>(
    null,
  );
  const pointer = useRef<Point>({ x: 0, y: 0 });
  const isActive = active !== null;

  const move = useEffectEvent(() => {
    if (!active || !stage.current || !frame.current) return;

    const step = edgePan(
      pointer.current,
      stage.current.getBoundingClientRect(),
      frame.current.getBoundingClientRect(),
    );
    if (!step) return;

    const { offset, scale } = active;
    setActive({
      scale,
      offset: { x: offset.x + step.x, y: offset.y + step.y },
    });
    onMove(pointer.current, step);
  });

  useEffect(() => {
    if (!isActive) return;

    const stop = everyFrame(() => move());

    return () => stop();
  }, [isActive]);

  return {
    active,
    start(offset: Point, scale: number) {
      setActive({ offset, scale });
    },
    stop() {
      setActive(null);
    },
    track(point: Point) {
      pointer.current = point;
    },
  };
}

/** Returns a function that stops it. */
function everyFrame(callback: () => void) {
  let request = requestAnimationFrame(tick);

  function tick() {
    callback();
    request = requestAnimationFrame(tick);
  }

  return () => cancelAnimationFrame(request);
}
