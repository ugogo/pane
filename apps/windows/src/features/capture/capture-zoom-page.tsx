import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { XIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { cn } from '@/lib/cn';
import { hideCaptureZoom, takeLatestCaptureFull } from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { loadImage } from '@/lib/load-image';
import { overlayControl } from '@/lib/overlay-control';
import { useKeyDown } from '@/lib/use-key-down';
import { useTauriEvent } from '@/lib/use-tauri-event';

async function loadCapture() {
  const { url } = await takeLatestCaptureFull();
  await loadImage(url);

  return url;
}

/** The latest capture in a large window, over the small preview. */
export function CaptureZoomPage() {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestRequest = useRef(0);

  function load() {
    latestRequest.current += 1;
    const request = latestRequest.current;

    loadCapture().then(
      (url) => {
        if (request === latestRequest.current) setSrc(url);
      },
      (e: unknown) => {
        if (request === latestRequest.current) setError(formatAppError(e));
      },
    );
  }

  const loadFirst = useEffectEvent(load);
  useEffect(() => loadFirst(), []);

  useTauriEvent('refresh-capture', () => {
    setSrc(null);
    setError(null);
    load();
  });

  useKeyDown((event) => {
    if (event.code !== 'Space' && event.code !== 'Escape') return;
    event.preventDefault();
    void hideCaptureZoom();
  });

  return (
    <div
      className="fixed inset-0 overflow-hidden rounded-lg border border-border bg-card shadow-popup"
      data-tauri-drag-region
    >
      {error ? (
        <p className="absolute inset-0 flex items-center justify-center overflow-y-auto p-3 text-center text-xs wrap-anywhere text-destructive-subtle-foreground">
          {error}
        </p>
      ) : null}
      {src && !error ? (
        <img
          alt="Enlarged capture preview"
          className="pointer-events-none size-full object-contain outline -outline-offset-1 outline-white/10"
          data-tauri-drag-region
          crossOrigin="anonymous"
          draggable={false}
          src={src}
        />
      ) : null}

      <Button
        aria-label="Close preview"
        className={cn('absolute top-2 right-2', overlayControl)}
        size="icon"
        title="Close (Esc)"
        variant="outline"
        onClick={() => void hideCaptureZoom()}
      >
        <Button.Icon icon={XIcon} />
      </Button>
    </div>
  );
}
