import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useRouterState } from '@tanstack/react-router';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CameraIcon,
  CheckIcon,
  DownloadIcon,
  LanguagesIcon,
  LightbulbIcon,
  Loader2Icon,
  MonitorIcon,
  PowerIcon,
  RotateCcwIcon,
  SmartphoneIcon,
  Volume2Icon,
} from 'lucide-react';
import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { Text } from '@pickle-ui/react/text';
import { AppBootFailure } from '@/components/app-boot-failure';
import { AppErrorBoundary } from '@/components/app-error-boundary';
import { AppNavLink } from '@/components/shell/app-nav-link';
import { AppSidebar } from '@/components/shell/app-sidebar';
import { AppTitlebar } from '@/components/shell/app-titlebar';
import { useAppBoot } from '@/lib/use-app-boot';
import { UpdateCheckContext } from '@/lib/update-check-context';
import { useUpdateCheck, type UpdateNoticeState } from '@/lib/use-update-check';
import { restartToApplyUpdate } from '@/lib/updater';

const modules = [
  {
    path: '/capture',
    label: 'Capture',
    title: 'Capture',
    description: 'Fullscreen and area capture with global shortcuts.',
    icon: CameraIcon,
  },
  {
    path: '/display',
    label: 'Display',
    title: 'Display',
    description: 'Monitor brightness and presets.',
    icon: MonitorIcon,
  },
  {
    path: '/sound',
    label: 'Sound',
    title: 'Sound',
    description: 'Default devices and volume.',
    icon: Volume2Icon,
  },
  {
    path: '/lights',
    label: 'Lights',
    title: 'Lights',
    description: 'Supported lighting hardware.',
    icon: LightbulbIcon,
  },
  {
    path: '/accent',
    label: 'Accents',
    title: 'Accents',
    description: 'Long-press letters for variants.',
    icon: LanguagesIcon,
  },
  {
    path: '/startup',
    label: 'System',
    title: 'System',
    description: 'Windows launch and power commands.',
    icon: PowerIcon,
  },
  {
    path: '/companion',
    label: 'Companion',
    title: 'Companion',
    description: 'Control Pane settings from your iPhone.',
    icon: SmartphoneIcon,
  },
  {
    path: '/diagnostics',
    label: 'Diagnostics',
    title: 'Diagnostics',
    description: 'Memory, startup timing, and process ID.',
    icon: ActivityIcon,
  },
] as const;

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MainShell({ children }: { children: ReactNode }) {
  const { isBooting, appVersion, bootError } = useAppBoot();
  const updateCheck = useUpdateCheck();

  if (bootError) return <AppBootFailure message={bootError} />;

  if (isBooting) {
    return (
      <div className="flex h-screen flex-col overflow-hidden">
        <AppTitlebar />
        <output
          className="flex flex-1 items-center justify-center bg-background"
          aria-label="Starting Pane"
        >
          <Loader2Icon
            aria-hidden
            className="animate-spin text-muted-foreground"
            size={16}
          />
        </output>
      </div>
    );
  }

  return (
    <MainShellErrorBoundary>
      <UpdateCheckContext.Provider value={updateCheck}>
        <AppShell
          appVersion={appVersion}
          updateNotice={updateCheck.notice}
          onInstallUpdate={updateCheck.install}
        >
          {children}
        </AppShell>
      </UpdateCheckContext.Provider>
    </MainShellErrorBoundary>
  );
}

function MainShellErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <AppErrorBoundary
      renderFallback={(message) => (
        <AppBootFailure title="Pane ran into a problem" message={message} />
      )}
    >
      {children}
    </AppErrorBoundary>
  );
}

function AppShell({
  appVersion,
  updateNotice,
  onInstallUpdate,
  children,
}: {
  appVersion: string | null;
  updateNotice: UpdateNoticeState;
  onInstallUpdate: () => void;
  children: ReactNode;
}) {
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const activeModule = modules.find((m) => m.path === pathname) ?? modules[0];

  useLayoutEffect(() => {
    contentScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <AppTitlebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-row max-md:flex-col">
        <AppSidebar>
          {modules.map(({ path, label, icon }) => (
            <AppNavLink
              key={path}
              active={pathname === path}
              icon={icon}
              label={label}
              to={path}
            />
          ))}
        </AppSidebar>

        <div
          ref={contentScrollRef}
          className="min-w-0 flex-1 overflow-y-auto bg-background"
        >
          <header className="sticky top-0 z-10 border-b border-border bg-background px-8 py-6">
            <div className="mx-auto flex w-full max-w-190 items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1">
                <Text as="h1" variant="h2" weight="bold">
                  {activeModule.title}
                </Text>
                <Text tone="muted">{activeModule.description}</Text>
              </div>
              <div className="shrink-0">
                <Text variant="code">
                  {appVersion ?? 'version unavailable'}
                </Text>
              </div>
            </div>
          </header>

          <main
            key={pathname}
            className="mx-auto w-full max-w-190 space-y-5 px-8 py-6"
          >
            <UpdateNotice
              state={updateNotice}
              onInstall={onInstallUpdate}
              onRestart={() => void restartToApplyUpdate()}
            />
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

function UpdateNotice({
  state,
  onInstall,
  onRestart,
}: {
  state: UpdateNoticeState;
  onInstall: () => void;
  onRestart: () => void;
}) {
  if (state.status === 'hidden') return null;

  if (state.status === 'error') {
    return (
      <Card>
        <Card.Content>
          <div className="flex items-start gap-2 text-destructive">
            <AlertTriangleIcon aria-hidden className="shrink-0" size={16} />
            <div className="min-w-0 flex-1">
              <Text tone="destructive" weight="bold">
                Update failed
              </Text>
              <Text tone="destructive">{state.message}</Text>
            </div>
          </div>
        </Card.Content>
      </Card>
    );
  }

  if (state.status === 'installed') {
    return (
      <NoticeCard
        icon={<CheckIcon aria-hidden size={16} />}
        title={`Pane ${state.version} is installed`}
        description="Restart when ready."
      >
        <Button onClick={onRestart}>
          <Button.Icon icon={RotateCcwIcon} />
          Restart
        </Button>
      </NoticeCard>
    );
  }

  const isInstalling = state.status === 'installing';
  const progress =
    isInstalling && state.contentLength
      ? Math.min(
          100,
          Math.round((state.downloadedBytes / state.contentLength) * 100),
        )
      : null;
  const progressLabel = isInstalling
    ? progress === null
      ? formatBytes(state.downloadedBytes)
      : `${progress}%`
    : null;

  return (
    <Card>
      <Card.Content>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            {isInstalling ? (
              <Loader2Icon aria-hidden className="animate-spin" size={16} />
            ) : (
              <DownloadIcon aria-hidden size={16} />
            )}
            <div className="min-w-0">
              <Text weight="bold">Pane {state.version} is available</Text>
              <Text tone="muted">
                {isInstalling ? 'Installing update...' : 'Update when ready.'}
              </Text>
            </div>
          </div>
          <Button disabled={isInstalling} onClick={onInstall}>
            {isInstalling ? (
              <Button.Icon icon={Loader2Icon} className="animate-spin" />
            ) : (
              <Button.Icon icon={DownloadIcon} />
            )}
            {isInstalling ? 'Installing' : 'Update'}
          </Button>
        </div>
        {isInstalling ? (
          <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${progress ?? 10}%` }}
              />
            </div>
            <div className="w-12 text-right">
              <Text as="span" tone="muted" variant="small">
                {progressLabel}
              </Text>
            </div>
          </div>
        ) : null}
      </Card.Content>
    </Card>
  );
}

function NoticeCard({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <Card.Content>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            {icon}
            <div className="min-w-0">
              <Text weight="bold">{title}</Text>
              <Text tone="muted">{description}</Text>
            </div>
          </div>
          {children}
        </div>
      </Card.Content>
    </Card>
  );
}
