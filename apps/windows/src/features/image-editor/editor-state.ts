import {
  draw,
  isVisible,
  type Annotation,
  type AnnotationKind,
} from './annotations';
import {
  clampRect,
  sameRect,
  wholeOf,
  type Point,
  type Rect,
  type Size,
} from './geometry';
import { gradients, type Gradient } from './gradients';

export type Tool = 'crop' | 'pan' | AnnotationKind;

export interface Capture {
  image: HTMLImageElement;
  sessionId: number;
  size: Size;
}

/** What undo and redo bring back. */
export interface Edit {
  crop: Rect;
  annotations: Annotation[];
}

/** Everything that a saved image depends on. */
type Look = Pick<EditorState, 'edit' | 'padding' | 'background'>;

export interface EditorState {
  capture: Capture | null;
  edit: Edit;
  undo: Edit[];
  redo: Edit[];
  selectedId: string | null;
  /** The annotation being drawn. */
  draft: Annotation | null;
  /** The rest stays the same from one capture to the next. */
  tool: Tool;
  color: string;
  /** As it looks on an image of `STROKE_BASE` pixels: see `strokeScale`. */
  strokeWidth: number;
  /** The width of the background around the crop. */
  padding: number;
  background: Gradient;
  save: 'idle' | 'busy' | 'done';
  /** What the editor opened with, to tell whether there is anything to lose. */
  opened: Look;
  error: string | null;
}

export type EditorAction =
  | { type: 'load'; capture: Capture; crop: Rect }
  | { type: 'fail'; error: string }
  | { type: 'set-tool'; tool: Tool }
  | { type: 'set-color'; color: string }
  | { type: 'set-stroke-width'; width: number }
  | { type: 'set-padding'; padding: number }
  | { type: 'set-background'; background: Gradient }
  /** These two show a change while a drag goes on. `commit` ends the drag. */
  | { type: 'set-crop'; crop: Rect }
  | { type: 'set-annotation'; annotation: Annotation }
  /** Adds one step to undo: from `before` to what is shown now. */
  | { type: 'commit'; before: Edit }
  | { type: 'select'; id: string }
  | {
      type: 'draw';
      id: string;
      kind: AnnotationKind;
      start: Point;
      point: Point;
    }
  | { type: 'finish-drawing' }
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset' }
  /** Goes back to what the editor opened with. */
  | { type: 'discard' }
  | { type: 'save' }
  | { type: 'saved' };

export type Dispatch = (action: EditorAction) => void;

const NOTHING: Edit = { crop: { x: 0, y: 0, w: 0, h: 0 }, annotations: [] };

export const initialState: EditorState = {
  capture: null,
  edit: NOTHING,
  undo: [],
  redo: [],
  selectedId: null,
  draft: null,
  tool: 'crop',
  color: '#f43f5e',
  strokeWidth: 8,
  padding: 0,
  background: gradients[0],
  save: 'idle',
  opened: { edit: NOTHING, padding: 0, background: gradients[0] },
  error: null,
};

export function editorReducer(
  state: EditorState,
  action: EditorAction,
): EditorState {
  const { capture, edit, undo, redo } = state;

  switch (action.type) {
    case 'load': {
      const { background, padding } = state;
      const edit = { crop: action.crop, annotations: [] };

      return {
        ...state,
        capture: action.capture,
        edit,
        opened: { edit, padding, background },
        undo: [],
        redo: [],
        selectedId: null,
        draft: null,
        save: 'idle',
        error: null,
      };
    }

    case 'fail':
      return { ...state, save: 'idle', error: action.error };

    case 'set-tool':
      return {
        ...state,
        tool: action.tool,
        selectedId: action.tool === 'crop' ? null : state.selectedId,
        draft: null,
      };

    case 'set-color':
      return restyle({ ...state, color: action.color }, (annotation) => ({
        ...annotation,
        color: action.color,
      }));

    case 'set-stroke-width':
      return restyle({ ...state, strokeWidth: action.width }, (annotation) =>
        annotation.kind === 'highlight'
          ? annotation
          : { ...annotation, width: action.width * strokeScale(capture) },
      );

    case 'set-padding':
      return { ...state, padding: action.padding, save: 'idle' };

    case 'set-background':
      return { ...state, background: action.background, save: 'idle' };

    case 'set-crop':
      return capture
        ? {
            ...state,
            edit: { ...edit, crop: clampRect(action.crop, capture.size) },
            save: 'idle',
          }
        : state;

    case 'set-annotation':
      return {
        ...state,
        edit: { ...edit, annotations: replace(edit, action.annotation) },
        save: 'idle',
      };

    case 'commit':
      return sameEdit(action.before, edit)
        ? state
        : { ...state, undo: [...undo, action.before], redo: [] };

    case 'select':
      return { ...state, selectedId: action.id, draft: null };

    case 'draw': {
      if (!capture) return state;
      const { id, kind, start, point } = action;
      const width = state.strokeWidth * strokeScale(capture);
      const style = { id, color: state.color, width };

      return {
        ...state,
        selectedId: null,
        draft: draw(kind, style, start, point, capture.size, state.draft),
      };
    }

    case 'finish-drawing': {
      const { draft } = state;
      if (!draft || !isVisible(draft)) return { ...state, draft: null };
      const annotations = [...edit.annotations, draft];

      return {
        ...change(state, { ...edit, annotations }),
        selectedId: draft.id,
      };
    }

    case 'delete': {
      const selected = selectedAnnotation(state);
      if (!selected) return state;

      return change(state, {
        ...edit,
        annotations: edit.annotations.filter((other) => other !== selected),
      });
    }

    case 'undo': {
      const previous = undo.at(-1);
      if (!previous) return state;

      return {
        ...change(state, previous),
        undo: undo.slice(0, -1),
        redo: [edit, ...redo],
      };
    }

    case 'redo': {
      const [next, ...rest] = redo;
      return next ? { ...change(state, next), redo: rest } : state;
    }

    case 'reset':
      return capture
        ? {
            ...change(state, { crop: wholeOf(capture.size), annotations: [] }),
            padding: initialState.padding,
            background: initialState.background,
          }
        : state;

    case 'discard':
      return {
        ...state,
        ...state.opened,
        undo: [],
        redo: [],
        selectedId: null,
        draft: null,
      };

    case 'save':
      return { ...state, save: 'busy', error: null };

    case 'saved':
      return { ...state, save: 'done' };
  }
}

export function selectedAnnotation({ edit, selectedId }: EditorState) {
  return edit.annotations.find(({ id }) => id === selectedId);
}

export function hasUnsavedChanges(state: EditorState) {
  const { background, edit, opened, padding, save } = state;
  if (save === 'done') return false;

  return (
    !sameEdit(edit, opened.edit) ||
    padding !== opened.padding ||
    (padding > 0 && background !== opened.background)
  );
}

/** Moves on to another edit, in a way that undo can take back. */
function change(state: EditorState, edit: Edit): EditorState {
  return {
    ...state,
    edit,
    undo: [...state.undo, state.edit],
    redo: [],
    selectedId: null,
    draft: null,
    save: 'idle',
  };
}

/** Gives the selected annotation another style, if there is one. */
function restyle(
  state: EditorState,
  style: (annotation: Annotation) => Annotation,
): EditorState {
  const selected = selectedAnnotation(state);
  if (!selected) return state;

  const next = style(selected);

  const isSame =
    next.color === selected.color && widthOf(next) === widthOf(selected);
  if (isSame) return state;

  return {
    ...change(state, { ...state.edit, annotations: replace(state.edit, next) }),
    selectedId: selected.id,
  };
}

/** A highlight has no stroke. */
function widthOf(annotation: Annotation) {
  return annotation.kind === 'highlight' ? null : annotation.width;
}

/** The longest side of an image where one step of the stroke is one pixel. */
const STROKE_BASE = 1280;

/** So that a stroke looks the same on a small capture and on a 4K screen. */
function strokeScale(capture: Capture | null) {
  if (!capture) return 1;
  const { width, height } = capture.size;

  return Math.max(width, height) / STROKE_BASE;
}

/** What the slider shows: null for a highlight. */
export function shownStroke(state: EditorState) {
  const selected = selectedAnnotation(state);
  if (!selected) return state.strokeWidth;
  const width = widthOf(selected);

  return width && Math.round(width / strokeScale(state.capture));
}

function replace({ annotations }: Edit, next: Annotation) {
  return annotations.map((old) => (old.id === next.id ? next : old));
}

function sameEdit(a: Edit, b: Edit) {
  return a.annotations === b.annotations && sameRect(a.crop, b.crop);
}
