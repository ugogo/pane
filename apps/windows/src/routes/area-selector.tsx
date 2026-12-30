import { createFileRoute } from '@tanstack/react-router';
import { AreaSelectorPage } from '@/features/capture/area-selector-page';

export const Route = createFileRoute('/area-selector')({
  component: AreaSelectorPage,
});
