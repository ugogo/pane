import { createFileRoute } from '@tanstack/react-router';
import { DisplayPage } from '@/features/display/display-page';

export const Route = createFileRoute('/_main/display')({
  component: DisplayPage,
});
