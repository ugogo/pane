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
  | { type: 'animation-end' }
  | { type: 'close' }
  | { type: 'fail'; error: string };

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
        return { ...state, error: null };
      }

      return isOpen && phase !== 'painting' && capture
        ? { phase: 'shrinking', capture, next: action.capture, error: null }
        : {
            phase: 'painting',
            capture: action.capture,
            next: null,
            error: null,
          };
    }

    case 'painted':
      return phase === 'painting' ? { ...state, phase: 'sliding-in' } : state;

    case 'animation-end':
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

    case 'fail':
      return { ...state, phase: 'shown', error: action.error };
  }
}
