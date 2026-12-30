import { createFileRoute, redirect } from '@tanstack/react-router';
import { lastPage } from '@/components/shell/last-page';

export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: lastPage() });
  },
});
