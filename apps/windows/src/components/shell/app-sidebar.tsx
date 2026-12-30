import type { ReactNode, Ref } from 'react';

export function AppSidebar({
  ref,
  children,
}: {
  ref: Ref<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <div className="w-[200px] shrink-0 border-r border-foreground/14 bg-black/32 px-4 py-5 inset-shadow-[-1px_0_0_--alpha(var(--color-black)/16%),1px_0_0_--alpha(var(--foreground)/12%)] max-md:w-full max-md:border-r-0 max-md:border-b max-md:border-b-foreground/9 max-md:px-3 max-md:py-2.5">
      <nav
        ref={ref}
        aria-label="Pane modules"
        className="flex flex-col gap-1 max-md:flex-row max-md:scroll-fade-x max-md:overflow-x-auto max-md:pb-0.5"
      >
        {children}
      </nav>
    </div>
  );
}
