import { createFileRoute } from '@tanstack/react-router';
import { CaptureZoomPage } from '@/features/capture/capture-zoom-page';

export const Route = createFileRoute('/capture-zoom')({
  component: CaptureZoomPage,
});
