import { XIcon } from 'lucide-react';
import { Text } from '@pickle-ui/react/text';
import { WindowControl } from '@/components/shell/window-control';
import { startWindowDrag } from '@/lib/start-window-drag';

export function ChildWindowTitlebar({
  title,
  closeLabel,
  onClose,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
}) {
  return (
    <div
      className="flex h-9 shrink-0 items-center border-b border-border pl-3.5"
      data-tauri-drag-region
      role="presentation"
      onMouseDown={startWindowDrag}
    >
      <Text as="span" variant="small" weight="bold">
        {title}
      </Text>
      <div className="ml-auto flex h-full shrink-0">
        <WindowControl
          aria-label={closeLabel}
          variant="close"
          onClick={onClose}
        >
          <XIcon aria-hidden size={16} />
        </WindowControl>
      </div>
    </div>
  );
}
