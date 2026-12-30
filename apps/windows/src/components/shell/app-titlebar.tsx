import { MinusIcon, PanelsTopLeftIcon, SquareIcon, XIcon } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Text } from '@pickle-ui/react/text';
import { WindowControl } from '@/components/shell/window-control';
import { APP_DISPLAY_NAME } from '@/lib/app-name';
import { startWindowDrag } from '@/lib/start-window-drag';

export function AppTitlebar() {
  return (
    <div
      className="flex h-9 items-center border-b border-border bg-black/32 inset-shadow-[0_1px_0_--alpha(var(--foreground)/8%),0_-1px_0_--alpha(var(--color-black)/20%)] select-none"
      data-tauri-drag-region
      role="presentation"
      onMouseDown={startWindowDrag}
    >
      <div
        className="flex min-w-0 items-center gap-2 px-3"
        data-tauri-drag-region
      >
        <span
          className="flex size-4 items-center justify-center rounded bg-primary text-primary-foreground"
          data-tauri-drag-region
        >
          <PanelsTopLeftIcon aria-hidden size={12} />
        </span>
        <span
          className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-foreground/86"
          data-tauri-drag-region
        >
          <Text as="span" variant="small">
            {APP_DISPLAY_NAME}
          </Text>
        </span>
      </div>
      <div className="ml-auto flex h-full">
        <WindowControl
          aria-label="Minimize"
          onClick={() =>
            void getCurrentWindow().minimize().catch(console.error)
          }
        >
          <MinusIcon aria-hidden size={14} />
        </WindowControl>
        <WindowControl
          aria-label="Maximize or restore"
          onClick={() =>
            void getCurrentWindow().toggleMaximize().catch(console.error)
          }
        >
          <SquareIcon aria-hidden size={12} />
        </WindowControl>
        <WindowControl
          aria-label="Close to tray"
          variant="close"
          onClick={() => void getCurrentWindow().hide().catch(console.error)}
        >
          <XIcon aria-hidden size={14} />
        </WindowControl>
      </div>
    </div>
  );
}
