import type { ReactElement } from 'react';
import { Tooltip } from '@pickle-ui/react/tooltip';

/**
 * Says what a button does, on hover and on keyboard focus. Not for the preview and
 * the zoom: those windows are small and would cut it off, so they use `title`.
 */
export function Hint({
  text,
  children,
}: {
  text: string;
  children: ReactElement;
}) {
  return (
    <Tooltip
      onOpenChange={(_, { allowPropagation, reason }) => {
        // Escape also closes the window that the button is in.
        if (reason === 'escape-key') allowPropagation();
      }}
    >
      {/* A tooltip is only seen, so screen readers need the text too. */}
      <Tooltip.Trigger aria-description={text} render={children} />
      <Tooltip.Content>{text}</Tooltip.Content>
    </Tooltip>
  );
}
