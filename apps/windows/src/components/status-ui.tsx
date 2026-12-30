import type { ReactNode } from 'react';
import { Badge, type BadgeProps } from '@pickle-ui/react/badge';
import { Text } from '@pickle-ui/react/text';
import type { Status } from '@/lib/status';

function badgeVariant(status: Status): BadgeProps['variant'] {
  if (status === 'fail') return 'error';
  if (status === 'pass') return 'success';
  if (status === 'disabled') return 'secondary';
  return 'outline';
}

export function StatusBadge({
  status,
  children,
}: {
  status: Status;
  children?: ReactNode;
}) {
  if (status === 'idle') return null;
  return (
    <Badge variant={badgeVariant(status)}>
      {children ?? labelFromStatus(status)}
    </Badge>
  );
}

export function StatusText({
  status,
  children,
}: {
  status: Status;
  children: ReactNode;
}) {
  return (
    <Text
      role={status === 'fail' ? 'alert' : 'status'}
      tone={status === 'fail' ? 'destructive' : 'muted'}
    >
      {children}
    </Text>
  );
}

function labelFromStatus(status: Status) {
  switch (status) {
    case 'pass':
      return 'OK';
    case 'warn':
      return 'Check';
    case 'fail':
      return 'Error';
    case 'disabled':
      return 'Unavailable';
    case 'idle':
      return null;
  }
}
