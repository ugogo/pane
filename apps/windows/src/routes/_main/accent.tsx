import { createFileRoute } from '@tanstack/react-router';
import { AccentPage } from '@/features/accent/accent-page';

export const Route = createFileRoute('/_main/accent')({
  component: AccentPage,
});
