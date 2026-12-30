import { useEffect, useEffectEvent, useReducer, useRef } from 'react';
import {
  ClipboardIcon,
  DownloadIcon,
  FolderOpenIcon,
  PenIcon,
  XIcon,
} from 'lucide-react';
import { Badge } from '@pickle-ui/react/badge';
import { afterPaint } from '@/lib/after-paint';
import { cn } from '@/lib/cn';
import {
  copyCaptureToClipboard,
  hideCapturePreview,
  previewReady,
  saveCapture,
  showImageEditor,
  showSavedCapture,
  takeLatestCapture,
  toggleCaptureZoom,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { loadImage } from '@/lib/load-image';
import { overlayControl } from '@/lib/overlay-control';
import { useKeyDown } from '@/lib/use-key-down';
import { useTauriEvent } from '@/lib/use-tauri-event';
import { ActionButton, CornerButton, onHover } from './preview-buttons';
import { initialState, isMoving, previewReducer } from './preview-state';
import './preview.css';

/** After a copy, in milliseconds. */
const COPIED_CLOSE_DELAY = 2200;
/** Whoever uses the keyboard pastes next, which needs the focus back. */
const COPIED_BY_KEY_CLOSE_DELAY = 400;
/** Leaves time to open the folder. */
const SAVED_CLOSE_DELAY = 4000;

/** Waits for the image too, so that the window never shows without it. */
async function loadCapture() {
  const capture = await takeLatestCapture();
  if (capture) await loadImage(capture.url);

  return capture;
}

/** The latest capture in a small window that slides in over the desktop. */
export function PreviewPage() {
  const [state, dispatch] = useReducer(previewReducer, initialState);
  const { capture, error, phase } = state;
  const card = useRef<HTMLDivElement>(null);
  const latestRequest = useRef(0);
  const closeTimer = useRef<number>(undefined);

  function showError(e: unknown) {
    dispatch({ type: 'fail', error: formatAppError(e) });
  }

  function load() {
    window.clearTimeout(closeTimer.current);
    latestRequest.current += 1;
    const turn = latestRequest.current;

    loadCapture()
      .then((latest) => {
        if (turn !== latestRequest.current) return;
        if (latest) dispatch({ type: 'show', capture: { ...latest, turn } });
        // An empty window would only be in the way of the desktop.
        else return hideCapturePreview();
      })
      .catch((e: unknown) => {
        // The image of a capture is gone once there is another one.
        if (turn !== latestRequest.current) return;
        dispatch({ type: 'fail-to-load', error: formatAppError(e) });
      });
  }

  const loadFirst = useEffectEvent(load);
  useEffect(() => loadFirst(), []);

  // Rust sends this each time it shows the window or changes the capture.
  useTauriEvent('refresh-capture', load);
  const slideIn = useEffectEvent(() => {
    previewReady().then(() => dispatch({ type: 'painted' }), showError);
  });

  // Windows would show an empty window if the motion started any sooner.
  useEffect(() => {
    if (phase !== 'painting') return;
    const cancel = afterPaint(() => slideIn());

    return () => cancel();
  }, [phase, capture]);

  const settle = useEffectEvent(() => {
    if (phase === 'closing') hideCapturePreview().catch(showError);
    dispatch({ type: 'settled' });
  });

  // An event would not come when there is nothing left to move, for example when the
  // preview closes before it came into sight.
  useEffect(() => {
    if (!isMoving(phase) || !card.current) return;
    let isCurrent = true;
    const motions = card.current.getAnimations();

    void Promise.allSettled(motions.map(({ finished }) => finished)).then(
      () => isCurrent && settle(),
    );

    return () => {
      isCurrent = false;
    };
  }, [phase]);

  function close() {
    window.clearTimeout(closeTimer.current);
    dispatch({ type: 'close' });
  }

  /** At once: a motion would only make a key feel slow. */
  function hide() {
    window.clearTimeout(closeTimer.current);
    dispatch({ type: 'hide' });
    hideCapturePreview().catch(showError);
  }

  function edit() {
    void showImageEditor().catch(showError);
  }

  useKeyDown((event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;

    switch (event.code) {
      case 'Escape':
        hide();
        break;
      case 'KeyE':
        if (capture) edit();
        break;
      case 'Space':
        // It would also press the button that has the focus.
        event.preventDefault();
        if (capture) toggleCaptureZoom().catch(showError);
        break;
    }
  });

  function closeSoon(delay: number, leave = close) {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(leave, delay);
  }

  return (
    <div className="fixed inset-0 overflow-hidden" data-tauri-drag-region>
      <div
        ref={card}
        className="capture-preview group absolute bottom-0 left-0 h-[200px] w-[250px] overflow-hidden rounded-lg border border-border bg-card text-foreground shadow-popup"
        data-phase={phase}
        data-tauri-drag-region
      >
        {capture ? (
          <>
            <img
              alt="Capture preview"
              className="pointer-events-none size-full object-contain outline -outline-offset-1 outline-white/10"
              crossOrigin="anonymous"
              draggable={false}
              src={capture.url}
            />
            <div
              key={capture.turn}
              className={cn(
                'absolute inset-0 flex items-center justify-center gap-2 bg-preview-overlay',
                onHover,
                // A key can run an action while nothing is hovered.
                'has-data-busy:opacity-100 has-data-done:opacity-100',
              )}
            >
              <ActionButton
                icon={ClipboardIcon}
                label="Copy"
                letter="C"
                doneLabel="Copied"
                run={() => copyCaptureToClipboard(capture.id)}
                onStart={() => dispatch({ type: 'retry' })}
                onDone={(byKey) =>
                  byKey
                    ? closeSoon(COPIED_BY_KEY_CLOSE_DELAY, hide)
                    : closeSoon(COPIED_CLOSE_DELAY)
                }
                onError={showError}
              />
              <ActionButton
                icon={DownloadIcon}
                label="Save"
                letter="S"
                doneLabel="Saved"
                run={() => saveCapture(capture.id)}
                onStart={() => dispatch({ type: 'retry' })}
                afterwards={{
                  icon: FolderOpenIcon,
                  hint: 'Show in folder',
                  run: () => showSavedCapture().then(close),
                }}
                onDone={() => closeSoon(SAVED_CLOSE_DELAY)}
                onError={showError}
              />
            </div>
            <CornerButton
              className="left-1.5"
              icon={PenIcon}
              label="Edit capture"
              hint="Edit (E)"
              onClick={edit}
            />
            <Badge
              className={cn(
                'pointer-events-none absolute bottom-1.5 left-1.5 font-mono',
                overlayControl,
                onHover,
                error && 'hidden',
              )}
              variant="outline"
            >
              {capture.width} × {capture.height}
            </Badge>
          </>
        ) : null}

        {error ? (
          <p
            className={cn(
              'absolute bg-card p-2 text-center text-xs wrap-anywhere text-destructive-subtle-foreground',
              // With a capture, its buttons stay in reach to try again.
              capture
                ? 'inset-x-0 bottom-0'
                : 'inset-0 flex items-center justify-center overflow-y-auto',
            )}
            role="alert"
            title={error}
          >
            {/* The padding must not show the start of a fourth line. */}
            <span className={cn(capture && 'line-clamp-3')}>{error}</span>
          </p>
        ) : null}

        <CornerButton
          className="right-1.5"
          icon={XIcon}
          label="Close preview"
          hint="Close (Esc)"
          onClick={close}
        />
      </div>
    </div>
  );
}
