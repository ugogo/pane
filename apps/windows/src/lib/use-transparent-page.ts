import { useEffect } from 'react';

/** For a window that shows the desktop behind it. */
export function useTransparentPage() {
  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
  }, []);
}
