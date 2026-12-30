import { useEffect, useState, type RefObject } from 'react';
import type { Size } from './geometry';

/** The inner size of an element. Null until it is measured. */
export function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // It also reports the first size.
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      setSize({ width, height });
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [ref]);

  return size;
}
