import { Outlet } from '@tanstack/react-router';
import { Toast } from '@pickle-ui/react/toast';
import { AppBootFailure } from '@/components/app-boot-failure';
import { AppErrorBoundary } from '@/components/app-error-boundary';
import { LateSpinner } from '@/components/late-spinner';
import { PaneQueryProvider } from '@/lib/query-provider';
import { useAppBoot } from '@/lib/use-app-boot';
import { UpdatesContext, useUpdateState } from '@/lib/updates';
import { AppTitlebar } from './app-titlebar';
import { MainShell } from './main-shell';

/** What every page of the main window shares. Popups have none of it. */
export function MainLayout() {
  const { isBooting, appVersion, bootError } = useAppBoot();
  const updates = useUpdateState();

  if (bootError) return <AppBootFailure message={bootError} />;

  if (isBooting) {
    return (
      <div className="flex h-screen flex-col overflow-hidden">
        <AppTitlebar />
        <div className="flex flex-1 items-center justify-center bg-background">
          <LateSpinner label="Starting Pane" />
        </div>
      </div>
    );
  }

  return (
    <AppErrorBoundary
      renderFallback={(message) => (
        <AppBootFailure title="Pane ran into a problem" message={message} />
      )}
    >
      <PaneQueryProvider>
        <UpdatesContext value={updates}>
          <Toast.Provider>
            <MainShell appVersion={appVersion}>
              <Outlet />
            </MainShell>
          </Toast.Provider>
        </UpdatesContext>
      </PaneQueryProvider>
    </AppErrorBoundary>
  );
}
