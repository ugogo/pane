import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import { AlertTriangleIcon } from 'lucide-react';
import { Alert } from '@pickle-ui/react/alert';
import { ChildWindowTitlebar } from '@/components/shell/child-window-titlebar';
import {
  finishEdit as closeAfterEdit,
  hideImageEditor,
  getEditorSettings,
  saveEditorSettings,
  takeLatestCaptureEdit,
} from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { loadImage } from '@/lib/load-image';
import { useTauriEvent } from '@/lib/use-tauri-event';
import { DiscardDialog } from './discard-dialog';
import { EditorPanel } from './editor-panel';
import { toSettings, toStyle, type Style } from './editor-settings';
import { EditorStage } from './editor-stage';
import {
  editorReducer,
  hasUnsavedChanges,
  initialState,
  type Capture,
  type EditorState,
} from './editor-state';
import type { Rect } from './geometry';
import { saveEdit } from './save-edit';
import { useShortcuts } from './use-shortcuts';
import './image-editor.css';

async function takeCapture(): Promise<{ capture: Capture; crop: Rect }> {
  const { crop, height, sessionId, url, width } = await takeLatestCaptureEdit();
  const image = await loadImage(url);

  return {
    capture: { image, sessionId, size: { width, height } },
    crop: { x: crop.x, y: crop.y, w: crop.width, h: crop.height },
  };
}

/** How the editor was left. Without that it still works, with its defaults. */
function readStyle(): Promise<Style> {
  return getEditorSettings().then(toStyle, (e) => {
    console.error(e);
    return initialState;
  });
}

/** What makes the editor drop the current edit. */
type Leaving = 'close' | 'next-capture';

async function finishEdit(
  capture: Capture,
  state: EditorState,
  copies: boolean,
) {
  const id = await saveEdit(capture, state);
  await closeAfterEdit(copies ? id : null);
}

/** The controls wait for the style, which would undo a change made before it. */
export function ImageEditorPage() {
  const [style, setStyle] = useState<Style | null>(null);

  useEffect(() => {
    void readStyle().then(setStyle);
  }, []);

  return style ? <ImageEditor style={style} /> : null;
}

function ImageEditor({ style }: { style: Style }) {
  const [state, dispatch] = useReducer(editorReducer, {
    ...initialState,
    ...style,
  });
  const { capture, error } = state;
  const isLoading = useRef(false);
  /** Waits for the user to decide about unsaved changes. */
  const [leaving, setLeaving] = useState<Leaving | null>(null);

  function showError(e: unknown) {
    dispatch({ type: 'fail', error: formatAppError(e) });
  }

  /** Rust starts a session on every call, so there must be one at a time. */
  function load() {
    if (isLoading.current) return;
    isLoading.current = true;

    void takeCapture()
      .then((taken) => dispatch({ type: 'load', ...taken }))
      .catch(showError)
      .finally(() => {
        isLoading.current = false;
      });
  }

  const loadFirst = useEffectEvent(load);
  useEffect(() => loadFirst(), []);

  function keepStyle() {
    void saveEditorSettings(toSettings(state)).catch(showError);
  }

  function go(to: Leaving) {
    if (to === 'next-capture') {
      load();
      return;
    }

    keepStyle();
    void hideImageEditor();
  }

  /** Runs what would lose unsaved changes, or asks first. */
  function leave(to: Leaving) {
    if (hasUnsavedChanges(state)) setLeaving(to);
    else go(to);
  }

  function discard() {
    if (!leaving) return;
    dispatch({ type: 'discard' });
    setLeaving(null);
    go(leaving);
  }

  // The window stays open between captures, hidden.
  useTauriEvent('refresh-capture', () => leave('next-capture'));
  useTauriEvent('close-editor', () => leave('close'));

  function save(copies: boolean) {
    if (!capture || state.save === 'busy') return;
    dispatch({ type: 'save' });

    finishEdit(capture, state, copies).then(() => {
      dispatch({ type: 'saved' });
      keepStyle();
      setLeaving(null);
    }, showError);
  }

  useShortcuts({
    enabled: leaving === null,
    dispatch,
    onClose: () => leave('close'),
    onCopy: () => save(true),
    onSave: () => save(false),
  });

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-card text-foreground">
      <ChildWindowTitlebar
        title="Edit capture"
        closeLabel="Close editor"
        onClose={() => leave('close')}
      />

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 bg-secondary">
          {capture ? (
            <EditorStage
              key={capture.sessionId}
              capture={capture}
              state={state}
              dispatch={dispatch}
            />
          ) : null}
          {error ? (
            // The color of the alert is translucent, and the handles lie on top.
            <div className="absolute inset-x-5 top-5 z-10 mx-auto max-w-md rounded-xl bg-background">
              <Alert role="alert" variant="destructive">
                <Alert.Icon>
                  <AlertTriangleIcon />
                </Alert.Icon>
                <Alert.Title className="wrap-anywhere">{error}</Alert.Title>
              </Alert>
            </div>
          ) : null}
        </div>

        <EditorPanel
          state={state}
          dispatch={dispatch}
          onCopy={() => save(true)}
          onSave={() => save(false)}
        />
      </div>

      <DiscardDialog
        open={leaving !== null}
        onKeep={() => setLeaving(null)}
        onDiscard={discard}
      />
    </div>
  );
}
