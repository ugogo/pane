import { useState } from 'react';
import { CheckIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { cn } from '@/lib/cn';
import { overlayControl } from '@/lib/overlay-control';
import { isCtrl, useKeyDown } from '@/lib/use-key-down';

/** For what shows only while the preview is hovered or has the focus. */
export const onHover =
  'opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100';

export function CornerButton({
  className,
  icon,
  label,
  hint,
  onClick,
}: {
  className: string;
  icon: LucideIcon;
  label: string;
  hint: string;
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
      title={hint}
      variant="outline"
      onClick={onClick}
    >
      <Button.Icon icon={icon} />
    </Button>
  );
}

/** A button that says when its action is done. Ctrl and the letter do the same. */
export function ActionButton({
  icon,
  label,
  letter,
  doneLabel,
  run,
  afterwards,
  onDone,
  onError,
}: {
  icon: LucideIcon;
  label: string;
  letter: string;
  doneLabel: string;
  run: () => Promise<unknown>;
  /** What the button does once its action is done. Otherwise the same again. */
  afterwards?: {
    icon: LucideIcon;
    hint: string;
    run: () => Promise<unknown>;
  };
  onDone: () => void;
  onError: (error: unknown) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'busy' | 'done'>('idle');
  const isDone = status === 'done';
  const next = isDone ? afterwards : undefined;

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

  useKeyDown((event) => {
    if (!isCtrl(event, letter)) return;
    event.preventDefault();
    if (!event.repeat && status !== 'busy' && !next) start();
  });

  return (
    <Button
      className={overlayControl}
      data-busy={status === 'busy' ? '' : undefined}
      data-done={isDone ? '' : undefined}
      disabled={status === 'busy'}
      title={next ? next.hint : `${label} (Ctrl+${letter})`}
      variant="outline"
      onClick={() => (next ? void next.run().catch(onError) : start())}
    >
      <Button.Icon icon={isDone ? (next?.icon ?? CheckIcon) : icon} />
      {isDone ? doneLabel : label}
    </Button>
  );
}
