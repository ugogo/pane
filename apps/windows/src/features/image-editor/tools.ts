import {
  ArrowUpRightIcon,
  CropIcon,
  HandIcon,
  HighlighterIcon,
  PenIcon,
  RectangleHorizontalIcon,
  type LucideIcon,
} from 'lucide-react';
import type { Tool } from './editor-state';

/** `code` is the key that selects the tool, and `hint` its name. */
export const tools: {
  id: Tool;
  label: string;
  icon: LucideIcon;
  code: string;
  hint: string;
}[] = [
  { id: 'crop', label: 'Crop', icon: CropIcon, code: 'KeyC', hint: 'C' },
  {
    id: 'pan',
    label: 'Hand (pan)',
    icon: HandIcon,
    code: 'Space',
    hint: 'Space',
  },
  {
    id: 'arrow',
    label: 'Arrow',
    icon: ArrowUpRightIcon,
    code: 'KeyA',
    hint: 'A',
  },
  {
    id: 'rect',
    label: 'Rectangle',
    icon: RectangleHorizontalIcon,
    code: 'KeyR',
    hint: 'R',
  },
  {
    id: 'highlight',
    label: 'Highlight',
    icon: HighlighterIcon,
    code: 'KeyH',
    hint: 'H',
  },
  { id: 'pen', label: 'Pen', icon: PenIcon, code: 'KeyP', hint: 'P' },
];
