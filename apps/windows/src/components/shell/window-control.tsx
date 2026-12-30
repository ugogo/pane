import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/cn';

export function WindowControl({
  variant = 'default',
  className,
  type = 'button',
  ...props
}: ComponentPropsWithoutRef<'button'> & {
  variant?: 'default' | 'close';
}) {
  return (
    <button
      {...props}
      type={type}
      className={cn(
        'grid h-9 w-[46px] cursor-pointer place-items-center border-0 bg-transparent p-0 text-foreground/72 hover:bg-foreground/9 hover:text-foreground active:bg-foreground/6',
        // The red of Windows' own close button.
        variant === 'close' &&
          'hover:bg-[rgb(196_43_28/0.9)] active:bg-[rgb(196_43_28/0.7)]',
        className,
      )}
    />
  );
}
