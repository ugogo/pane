import type { ReactNode } from 'react';
import { StatusText } from '@/components/status-ui';
import type { Status } from '@/lib/status';

/**
 * What is wrong with what the page shows, right below its toolbar. How an action
 * went belongs in a toast, through `useNotify`.
 */
export function PageStatus({
  status,
  children,
}: {
  status: Status;
  children?: ReactNode;
}) {
  if (!children) return null;
  return <StatusText status={status}>{children}</StatusText>;
}
