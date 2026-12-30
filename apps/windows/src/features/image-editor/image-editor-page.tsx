import { useEffect, useEffectEvent, useReducer, useRef } from 'react';
import { AlertTriangleIcon, XIcon } from 'lucide-react';
import { Alert } from '@pickle-ui/react/alert';
import { Text } from '@pickle-ui/react/text';
import { ChildWindowTitlebar } from '@/components/shell/child-window-titlebar';
import { hideImageEditor, takeLatestCaptureEdit } from '@/lib/commands';
import { formatAppError } from '@/lib/format-app-error';
import { useTauriEvent } from '@/lib/use-tauri-event';
import { useTransparentPage } from '@/lib/use-transparent-page';
import { loadImage } from './canvas';
import { EditorPanel } from './editor-panel';
import { EditorStage } from './editor-stage';
import { editorReducer, initialState, type Capture } from './editor-state';
import type { Rect } from './geometry';
import { saveEdit } from './save-edit';
import { useShortcuts } from './use-shortcuts';
import '@/styles/image-editor.css';

async function takeCapture(): Promise<{ capture: Capture; crop: Rect }> {
  const { crop, dataUrl, height, sessionId, width } =
    await takeLatestCaptureEdit();
  const image = await loadImage(dataUrl);

  return {
    capture: { image, sessionId, size: { width, height } },
    crop: { x: crop.x, y: crop.y, w: crop.width, h: crop.height },
  };
}

export function ImageEditorPage() {
  const [state, dispatch] = useReducer(editorReducer, initialState);
  const { capture, error } = state;
  const isLoading = useRef(false);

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

  // The window stays open between captures, hidden.
  useTauriEvent('refresh-capture', load);
  useTransparentPage();
  useShortcuts(dispatch);

  function save() {
    if (!capture) return;
    dispatch({ type: 'save' });
    saveEdit(capture, state).then(() => dispatch({ type: 'saved' }), showError);
  }

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-card text-foreground">
      <ChildWindowTitlebar
        title={
          <Text as="span" variant="small" weight="bold">
            Edit capture
          </Text>
        }
        closeLabel="Close editor"
        onClose={() => void hideImageEditor()}
        closeIcon={<XIcon aria-hidden size={16} />}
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
            <Alert
              className="absolute inset-x-5 top-5 mx-auto w-auto max-w-md"
              role="alert"
              variant="destructive"
            >
              <Alert.Icon>
                <AlertTriangleIcon />
              </Alert.Icon>
              <Alert.Title>{error}</Alert.Title>
            </Alert>
          ) : null}
        </div>

        <EditorPanel state={state} dispatch={dispatch} onSave={save} />
      </div>
    </div>
  );
}
