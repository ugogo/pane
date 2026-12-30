import { Text } from '@pickle-ui/react/text';

export function EditorSectionHeading({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Text as="h2" variant="small" weight="bold" tone="muted">
      {children}
    </Text>
  );
}
