import { expect, test } from '@playwright/test';
import {
  editorReducer,
  initialState,
  shownStroke,
  type EditorAction,
  type EditorState,
} from '../src/features/image-editor/editor-state';
import {
  clampRect,
  moveRect,
  rectBetween,
  resizeRect,
} from '../src/features/image-editor/geometry';
import {
  edgePan,
  fitScale,
  NOT_ZOOMED,
  offsetFromCrop,
  panBy,
  zoomAt,
} from '../src/features/image-editor/view';

const size = { width: 1000, height: 600 };
const whole = { x: 0, y: 0, w: 1000, h: 600 };

function run(...actions: EditorAction[]) {
  return actions.reduce<EditorState>(editorReducer, initialState);
}

const load: EditorAction = {
  type: 'load',
  capture: { image: {} as HTMLImageElement, sessionId: 1, size },
  crop: whole,
};

function drawRect(id: string): EditorAction[] {
  const start = { x: 100, y: 100 };
  const point = { x: 300, y: 200 };

  return [
    { type: 'draw', id, kind: 'rect', start, point: start },
    { type: 'draw', id, kind: 'rect', start, point },
    { type: 'finish-drawing' },
  ];
}

const ids = ({ edit }: EditorState) => edit.annotations.map(({ id }) => id);

test('a stroke is as wide on a 4K capture as on a small one', () => {
  const load4K: EditorAction = {
    ...load,
    type: 'load',
    capture: {
      image: {} as HTMLImageElement,
      sessionId: 1,
      size: { width: 3840, height: 2160 },
    },
    crop: { x: 0, y: 0, w: 3840, h: 2160 },
  };

  const drawn = run(load4K, ...drawRect('a'));
  expect(drawn.edit.annotations[0]).toMatchObject({ width: 24 });
  expect(shownStroke(drawn)).toBe(8);

  const wider = editorReducer(drawn, { type: 'set-stroke-width', width: 10 });
  expect(wider.edit.annotations[0]).toMatchObject({ width: 30 });
  expect(shownStroke(wider)).toBe(10);
});

test.describe('geometry', () => {
  test('a rectangle can be drawn in any direction, inside the capture', () => {
    const expected = { x: 0, y: 50, w: 200, h: 550 };
    const from = { x: 200, y: 50 };
    const to = { x: -30, y: 900 };

    expect(rectBetween(from, to, size)).toEqual(expected);
    expect(rectBetween(to, from, size)).toEqual(expected);
  });

  test('moving stops at the edges and keeps the size', () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    const moved = moveRect(rect, { x: 0, y: 0 }, { x: 5000, y: -5000 }, size);

    expect(moved).toEqual({ x: 800, y: 0, w: 200, h: 100 });
  });

  test('a handle moves only its own sides, also past the opposite one', () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };

    expect(resizeRect(rect, 'e', { x: 400, y: 500 }, size)).toEqual({
      ...rect,
      w: 300,
    });
    expect(resizeRect(rect, 'w', { x: 350, y: 0 }, size)).toEqual({
      ...rect,
      x: 300,
      w: 50,
    });
  });

  test('typed numbers become a valid crop', () => {
    const typed = { x: 990, y: -5, w: NaN, h: 9999 };

    expect(clampRect(typed, size)).toEqual({ x: 990, y: 0, w: 1, h: 600 });
  });
});

test.describe('state', () => {
  test('undo and redo go through the edits', () => {
    const drawn = run(load, ...drawRect('a'), ...drawRect('b'));
    expect(ids(drawn)).toEqual(['a', 'b']);
    expect(drawn.selectedId).toBe('b');

    const undone = editorReducer(drawn, { type: 'undo' });
    expect(ids(undone)).toEqual(['a']);
    expect(ids(editorReducer(undone, { type: 'redo' }))).toEqual(['a', 'b']);

    const other = drawRect('c').reduce(editorReducer, undone);
    expect(ids(other)).toEqual(['a', 'c']);
    expect(other.redo).toEqual([]);
  });

  test('a drag is one step, and nothing when it changed nothing', () => {
    const loaded = run(load);
    const commit: EditorAction = { type: 'commit', before: loaded.edit };
    const crop = { x: 10, y: 10, w: 100, h: 100 };

    const drag: EditorAction[] = [
      { type: 'set-crop', crop: { ...crop, w: 50 } },
      { type: 'set-crop', crop },
      commit,
    ];
    const dragged = drag.reduce(editorReducer, loaded);
    expect(dragged.undo).toHaveLength(1);
    expect(editorReducer(dragged, { type: 'undo' }).edit.crop).toEqual(whole);

    expect(editorReducer(loaded, commit).undo).toEqual([]);
  });

  test('a style changes the selected annotation and the next one', () => {
    const state = run(load, ...drawRect('a'), {
      type: 'set-color',
      color: 'red',
    });

    expect(state.color).toBe('red');
    expect(state.edit.annotations[0].color).toBe('red');
    expect(state.selectedId).toBe('a');
  });

  test('deleting removes the selected annotation only', () => {
    const state = run(
      load,
      ...drawRect('a'),
      ...drawRect('b'),
      { type: 'select', id: 'a' },
      { type: 'delete' },
      { type: 'delete' },
    );

    expect(ids(state)).toEqual(['b']);
  });

  test('a new capture starts clean but keeps the tool and style', () => {
    const state = run(
      load,
      { type: 'set-tool', tool: 'pen' },
      { type: 'set-color', color: 'red' },
      ...drawRect('a'),
      { type: 'saved' },
      load,
    );

    expect(state).toMatchObject({ tool: 'pen', color: 'red', save: 'idle' });
    expect(state.edit).toEqual({ crop: whole, annotations: [] });
    expect(state.undo).toEqual([]);
  });
});

test.describe('view', () => {
  const stage = { width: 540, height: 640 };

  test('a capture shrinks to fit and never grows', () => {
    expect(fitScale(stage, size)).toBe(0.5);
    expect(fitScale(stage, { width: 10, height: 10 })).toBe(1);
    expect(fitScale({ width: 0, height: 0 }, size)).toBe(1);
  });

  test('zooming keeps the point under the cursor in place', () => {
    const cursor = { x: 200, y: 100 };
    const view = zoomAt(NOT_ZOOMED, -300, cursor, stage);

    expect(view.zoom).toBeGreaterThan(1);
    // The point was at the cursor, which is `cursor` from the corner.
    expect(view.pan.x + cursor.x * view.zoom).toBeCloseTo(cursor.x);
    expect(view.pan.y + cursor.y * view.zoom).toBeCloseTo(cursor.y);
  });

  test('zooming out ends centered, and then nothing can be moved', () => {
    const zoomed = zoomAt(NOT_ZOOMED, -300, { x: 200, y: 100 }, stage);

    expect(zoomAt(zoomed, 5000, { x: 0, y: 0 }, stage)).toEqual(NOT_ZOOMED);
    expect(panBy(NOT_ZOOMED, 50, 50, stage)).toEqual(NOT_ZOOMED);
  });

  test('the crop stays in place when the whole capture shows again', () => {
    const crop = { x: 100, y: 50, w: 400, h: 300 };

    expect(offsetFromCrop(crop, size, 0.5)).toEqual({ x: 100, y: 50 });
    expect(offsetFromCrop(whole, size, 0.5)).toEqual({ x: 0, y: 0 });
  });

  test('the edge moves the capture until its end is in sight', () => {
    const box = (left: number, right: number) =>
      ({ left, right, top: 100, bottom: 200 }) as DOMRect;
    const window = { ...box(0, 500), top: 0, bottom: 500 } as DOMRect;
    const atEdge = { x: 495, y: 150 };

    expect(edgePan(atEdge, window, box(0, 900))?.x).toBeLessThan(0);
    expect(edgePan(atEdge, window, box(0, 480))).toBeNull();
    expect(edgePan({ x: 250, y: 150 }, window, box(0, 900))).toBeNull();
  });
});
