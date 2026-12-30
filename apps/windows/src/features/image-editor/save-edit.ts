import {
  commitLatestCaptureEdit,
  hideImageEditor,
  replaceLatestCaptureWithEdit,
} from '@/lib/commands';
import { renderEdit } from './canvas';
import type { Capture, EditorState } from './editor-state';

/** Replaces the latest capture with the edited one, and closes the editor. */
export async function saveEdit(
  { image, sessionId }: Capture,
  { background, edit, padding }: EditorState,
) {
  const { annotations, crop } = edit;

  if (annotations.length === 0 && padding === 0) {
    // Rust can crop the original, which is faster than sending a new image.
    const { x, y, w: width, h: height } = crop;
    await commitLatestCaptureEdit(sessionId, { x, y, width, height });
    return;
  }

  const dataUrl = renderEdit(image, edit, padding, background);
  await Promise.all([replaceLatestCaptureWithEdit(dataUrl), hideImageEditor()]);
}
