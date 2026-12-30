import { createFileRoute } from '@tanstack/react-router';
import { MainLayout } from '@/components/shell/main-layout';

/** The main window. Popups have their own routes, outside this folder. */
export const Route = createFileRoute('/_main')({ component: MainLayout });
