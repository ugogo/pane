import type { EditorSettings } from '@/lib/commands';
import type { EditorState } from './editor-state';
import { gradients } from './gradients';
import { tools } from './tools';

/** What stays the same from one capture to the next. */
export type Style = Pick<
  EditorState,
  'tool' | 'color' | 'strokeWidth' | 'padding' | 'background'
>;

/** Another version of Pane may have saved a tool that this one does not have. */
export function toStyle({ tool, background, ...rest }: EditorSettings): Style {
  return {
    ...rest,
    tool: tools.find(({ id }) => id === tool)?.id ?? tools[0].id,
    background: gradients.find(({ id }) => id === background) ?? gradients[0],
  };
}

export function toSettings(style: Style): EditorSettings {
  const { background, color, padding, strokeWidth, tool } = style;

  return { background: background.id, color, padding, strokeWidth, tool };
}
