import '@/lib/register-pane-fonts';
import '@/styles/shell.css';
import '@/styles/global.css';
import '@/styles/windows.source.css';
import { createRootRoute, Outlet } from '@tanstack/react-router';
import { AppErrorBoundary } from '@/components/app-error-boundary';

export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <AppErrorBoundary>
      <Outlet />
    </AppErrorBoundary>
  );
}
