import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { Text } from '@pickle-ui/react/text';
import { AppNavLink } from './app-nav-link';
import { AppSidebar } from './app-sidebar';
import { AppTitlebar } from './app-titlebar';
import { rememberPage } from './last-page';
import { modules } from './modules';
import { UpdateNotice } from './update-notice';
import { useOutsideChanges } from './use-outside-changes';

export function MainShell({
  appVersion,
  children,
}: {
  appVersion: string | null;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  useOutsideChanges();

  const active = modules.find(({ path }) => path === pathname) ?? modules[0];

  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: 'instant' });
    rememberPage(pathname);

    // In a narrow window the links scroll, and Pane can open on the last one.
    sidebar.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <AppTitlebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-row max-md:flex-col">
        <AppSidebar ref={sidebar}>
          {modules.map(({ path, title, icon }) => (
            <AppNavLink
              key={path}
              active={pathname === path}
              icon={icon}
              label={title}
              to={path}
            />
          ))}
        </AppSidebar>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
            <header className="sticky top-0 z-10 border-b border-border bg-background px-8 py-6">
              <div className="mx-auto flex w-full max-w-190 items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <Text as="h1" variant="h2" weight="bold">
                    {active.title}
                  </Text>
                  <Text tone="muted">{active.description}</Text>
                </div>
                <div className="shrink-0">
                  <Text variant="code">
                    {appVersion ?? 'version unavailable'}
                  </Text>
                </div>
              </div>
            </header>

            <main className="mx-auto w-full max-w-190 space-y-5 px-8 py-6">
              {children}
            </main>
          </div>

          {/* Below the page: it comes late, and would push the page away. */}
          <UpdateNotice />
        </div>
      </div>
    </div>
  );
}
