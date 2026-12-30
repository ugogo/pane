import type { ReactNode } from 'react';
import { Text } from '@pickle-ui/react/text';
import { YStack } from '@pickle-ui/react/y-stack';

export function PageSection({
  title,
  description,
  children,
  divider = false,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  divider?: boolean;
}) {
  return (
    <YStack gap={3}>
      {title || description ? (
        <YStack gap={1}>
          {title ? (
            <Text as="h2" weight="bold">
              {title}
            </Text>
          ) : null}
          {description ? <Text tone="muted">{description}</Text> : null}
        </YStack>
      ) : null}
      {children}
      {divider ? <hr className="border-[var(--app-border-medium)]" /> : null}
    </YStack>
  );
}
