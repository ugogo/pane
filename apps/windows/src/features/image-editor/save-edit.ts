import {
  commitLatestCaptureEdit,
  replaceLatestCaptureWithEdit,
} from '@/lib/commands';
import { renderEdit } from './canvas';
import type { Capture, EditorState } from './editor-state';

/** Replaces the latest capture with the edited one. Returns its number. */
export async function saveEdit(
  { image, sessionId }: Capture,
  { background, edit, padding }: EditorState,
): Promise<number> {
  const { annotations, crop } = edit;

  if (annotations.length === 0 && padding === 0) {
    // Rust can crop the original, which is faster than sending a new image.
    const { x, y, w: width, h: height } = crop;
    return commitLatestCaptureEdit(sessionId, { x, y, width, height });
  }

  const png = await renderEdit(image, edit, padding, background);
  return replaceLatestCaptureWithEdit(png);
}
