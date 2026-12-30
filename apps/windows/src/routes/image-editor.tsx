import { createFileRoute } from '@tanstack/react-router';
import { ImageEditorPage } from '@/features/image-editor/image-editor-page';

export const Route = createFileRoute('/image-editor')({
  component: ImageEditorPage,
});
