import { createFileRoute } from '@tanstack/react-router';
import { AccentPopup } from '@/features/accent/accent-popup';

export const Route = createFileRoute('/accent-popup')({
  validateSearch: ({ chars }): { chars?: string } => ({
    chars: typeof chars === 'string' ? chars : undefined,
  }),
  component: AccentPopupRoute,
});

function AccentPopupRoute() {
  const { chars = '' } = Route.useSearch();
  return <AccentPopup initial={chars.split(',').filter(Boolean)} />;
}
