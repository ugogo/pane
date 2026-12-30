import { useState } from 'react';
import { CheckIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { cn } from '@/lib/cn';
import { overlayControl } from '@/lib/overlay-control';
import { isCtrl, useKeyDown } from '@/lib/use-key-down';

/** For what shows only while the preview is hovered or has the focus. A touch screen
 * has no hover, so there it always shows. */
export const onHover =
  'opacity-0 transition-opacity ease-[ease] group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100';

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
  onStart,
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
  onStart: () => void;
  /** `byKey` is false for a click. */
  onDone: (byKey: boolean) => void;
  onError: (error: unknown) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'busy' | 'done'>('idle');
  const isDone = status === 'done';
  const next = isDone ? afterwards : undefined;

  function start(byKey: boolean) {
    setStatus('busy');
    onStart();
    run().then(
      () => {
        setStatus('done');
        onDone(byKey);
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
    if (!event.repeat && status !== 'busy' && !next) start(true);
  });

  return (
    <Button
      className={overlayControl}
      data-busy={status === 'busy' ? '' : undefined}
      data-done={isDone ? '' : undefined}
      disabled={status === 'busy'}
      title={next ? next.hint : `${label} (Ctrl+${letter})`}
      variant="outline"
      onClick={() => (next ? void next.run().catch(onError) : start(false))}
    >
      <Button.Icon icon={isDone ? (next?.icon ?? CheckIcon) : icon} />
      {/* As wide as the longer one, so that the other button stays in place. */}
      <span className="grid text-center *:col-start-1 *:row-start-1">
        <span className={cn(isDone && 'invisible')}>{label}</span>
        <span className={cn(!isDone && 'invisible')}>{doneLabel}</span>
      </span>
    </Button>
  );
}
