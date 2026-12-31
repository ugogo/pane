import type { ReactNode } from 'react';
import { Card } from '@pickle-ui/react/card';
import { Text } from '@pickle-ui/react/text';
import { XStack } from '@pickle-ui/react/x-stack';
import { YStack } from '@pickle-ui/react/y-stack';

/** One setting: what it does on the left, its control on the right. */
export function SettingCard({
  title,
  description,
  control,
  children,
}: {
  title: string;
  description: ReactNode;
  control: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card>
      <Card.Content>
        <YStack gap={2}>
          <XStack align="center" gap={4} justify="between" wrap="wrap">
            <div className="min-w-60 flex-1">
              <YStack gap={1}>
                <Card.Title render={(props) => <h2 {...props} />}>
                  {title}
                </Card.Title>
                <Text as="div" tone="muted">
                  {description}
                </Text>
              </YStack>
            </div>
            {control}
          </XStack>
          {children}
        </YStack>
      </Card.Content>
    </Card>
  );
}
