import { createFileRoute } from '@tanstack/react-router';
import { DiagnosticsPage } from '@/features/system/diagnostics-page';

export const Route = createFileRoute('/_main/diagnostics')({
  component: DiagnosticsPage,
});
