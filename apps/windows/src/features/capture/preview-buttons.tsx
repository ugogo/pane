import { useState } from 'react';
import { CheckIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { cn } from '@/lib/cn';
import { overlayControl } from '@/lib/overlay-control';

/** For what shows only while the preview is hovered or has the focus. */
export const onHover =
  'opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100';

export function CornerButton({
  className,
  icon,
  label,
  onClick,
}: {
  className: string;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      className={cn(
        'absolute top-1.5 z-[2]',
        overlayControl,
        onHover,
        className,
      )}
      size="icon-sm"
      variant="outline"
      onClick={onClick}
    >
      <Button.Icon icon={icon} />
    </Button>
  );
}

/** A button that says when its action is done. */
export function ActionButton({
  icon,
  label,
  doneLabel,
  run,
  onDone,
  onError,
}: {
  icon: LucideIcon;
  label: string;
  doneLabel: string;
  run: () => Promise<unknown>;
  onDone: () => void;
  onError: (error: unknown) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'busy' | 'done'>('idle');
  const isDone = status === 'done';

  function start() {
    setStatus('busy');
    run().then(
      () => {
        setStatus('done');
        onDone();
      },
      (e: unknown) => {
        setStatus('idle');
        onError(e);
      },
    );
  }

  return (
    <Button
      className={overlayControl}
      disabled={status === 'busy'}
      variant="outline"
      onClick={start}
    >
      <Button.Icon icon={isDone ? CheckIcon : icon} />
      {isDone ? doneLabel : label}
    </Button>
  );
}
