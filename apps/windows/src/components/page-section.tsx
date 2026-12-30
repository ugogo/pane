import type { ReactNode } from 'react';
import { Text } from '@pickle-ui/react/text';
import { YStack } from '@pickle-ui/react/y-stack';

export function PageSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <YStack gap={3}>
      <Text as="h2" weight="bold">
        {title}
      </Text>
      {children}
    </YStack>
  );
}
