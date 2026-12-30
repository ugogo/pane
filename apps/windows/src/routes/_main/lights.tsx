import { createFileRoute } from '@tanstack/react-router';
import { LightsPage } from '@/features/lights/lights-page';

export const Route = createFileRoute('/_main/lights')({
  component: LightsPage,
});
