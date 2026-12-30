import { createFileRoute } from '@tanstack/react-router';
import { SoundPage } from '@/features/sound/sound-page';

export const Route = createFileRoute('/_main/sound')({ component: SoundPage });
