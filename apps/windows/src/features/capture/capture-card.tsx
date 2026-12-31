import { Button } from '@pickle-ui/react/button';
import { Card } from '@pickle-ui/react/card';
import { Text } from '@pickle-ui/react/text';
import { YStack } from '@pickle-ui/react/y-stack';
import { ShortcutInput } from './shortcut-input';

/** One way to capture: a button, and the shortcut that does the same. */
export function CaptureCard({
  title,
  action,
  busy,
  shortcut,
  onCapture,
  onShortcut,
}: {
  title: string;
  action: string;
  busy: boolean;
  shortcut: string;
  onCapture: () => void;
  /** An empty shortcut removes it. */
  onShortcut: (shortcut: string) => void;
}) {
  return (
    <Card>
      <Card.Content>
        <YStack gap={2}>
          <Card.Title render={(props) => <h2 {...props} />}>{title}</Card.Title>
          <div className="grid">
            <Button disabled={busy} onClick={onCapture}>
              {action}
            </Button>
          </div>
        </YStack>
        <div className="mt-3">
          <YStack gap={1}>
            <Text tone="muted">Shortcut</Text>
            <ShortcutInput
              label={`${title} shortcut`}
              value={shortcut}
              onCommit={onShortcut}
              onClear={() => onShortcut('')}
            />
          </YStack>
        </div>
      </Card.Content>
    </Card>
  );
}
