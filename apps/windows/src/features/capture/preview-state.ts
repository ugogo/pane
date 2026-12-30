import type { CaptureImage } from '@/lib/commands';

/**
 * hidden → painting → sliding-in → shown, and closing → hidden. Another capture
 * takes the place of the shown one through shrinking → growing → shown.
 */
type Phase =
  | 'hidden'
  | 'painting'
  | 'sliding-in'
  | 'shown'
  | 'shrinking'
  | 'growing'
  | 'closing';

/** `turn` is new each time a capture shows, also when it is the same one. */
export type PreviewCapture = CaptureImage & { turn: number };

export interface PreviewState {
  phase: Phase;
  capture: PreviewCapture | null;
  /** Shows once the current one is out of sight. */
  next: PreviewCapture | null;
  error: string | null;
}

export type PreviewAction =
  | { type: 'show'; capture: PreviewCapture }
  | { type: 'painted' }
  /** The preview no longer moves. */
  | { type: 'settled' }
  | { type: 'close' }
  /** Without a motion: a key did it. */
  | { type: 'hide' }
  /** Something new is tried, so the last error says nothing any more. */
  | { type: 'retry' }
  | { type: 'fail'; error: string }
  /** There is nothing to show: the capture on screen is an older one. */
  | { type: 'fail-to-load'; error: string };

export function isMoving(phase: Phase) {
  return !['hidden', 'painting', 'shown'].includes(phase);
}

export const initialState: PreviewState = {
  phase: 'hidden',
  capture: null,
  next: null,
  error: null,
};

export function previewReducer(
  state: PreviewState,
  action: PreviewAction,
): PreviewState {
  const { capture, next, phase } = state;

  switch (action.type) {
    case 'show': {
      const isOpen = phase !== 'hidden' && phase !== 'closing';

      if (isOpen && action.capture.url === (next ?? capture)?.url) {
        return { ...state, error: action.capture.problem };
      }

      const error = action.capture.problem;

      return isOpen && phase !== 'painting' && capture
        ? { phase: 'shrinking', capture, next: action.capture, error }
        : {
            phase: 'painting',
            capture: action.capture,
            next: null,
            error,
          };
    }

    case 'painted':
      return phase === 'painting' ? { ...state, phase: 'sliding-in' } : state;

    case 'settled':
      switch (phase) {
        case 'shrinking':
          return { ...state, phase: 'growing', capture: next, next: null };
        case 'closing':
          return { ...state, phase: 'hidden' };
        default:
          return { ...state, phase: 'shown' };
      }

    case 'close':
      return { ...state, phase: 'closing' };

    case 'hide':
      return { ...state, phase: 'hidden' };

    case 'retry':
      return { ...state, error: null };

    case 'fail':
      return {
        phase: 'shown',
        capture: next ?? capture,
        next: null,
        error: action.error,
      };

    case 'fail-to-load':
      return {
        phase: 'shown',
        capture: null,
        next: null,
        error: action.error,
      };
  }
}
