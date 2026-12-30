import { createFileRoute } from '@tanstack/react-router';
import { PreviewPage } from '@/features/capture/preview-page';

export const Route = createFileRoute('/preview')({
  component: PreviewPage,
});
