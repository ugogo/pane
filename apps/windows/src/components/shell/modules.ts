import {
  ActivityIcon,
  CameraIcon,
  LanguagesIcon,
  LightbulbIcon,
  MonitorIcon,
  PowerIcon,
  Volume2Icon,
} from 'lucide-react';

/** The pages of the main window. Each one has a route in `routes/_main/`. */
export const modules = [
  {
    path: '/capture',
    title: 'Capture',
    description: 'Full screen and area capture with global shortcuts.',
    icon: CameraIcon,
  },
  {
    path: '/display',
    title: 'Display',
    description: 'Monitor brightness and presets.',
    icon: MonitorIcon,
  },
  {
    path: '/sound',
    title: 'Sound',
    description: 'Default devices and volume.',
    icon: Volume2Icon,
  },
  {
    path: '/lights',
    title: 'Lights',
    description: 'Colors, presets and screen sync.',
    icon: LightbulbIcon,
  },
  {
    path: '/accent',
    title: 'Accents',
    description: 'Long-press letters for variants.',
    icon: LanguagesIcon,
  },
  {
    path: '/startup',
    title: 'System',
    description: 'Windows launch and power commands.',
    icon: PowerIcon,
  },
  {
    path: '/diagnostics',
    title: 'Diagnostics',
    description: 'Memory, startup time and recent problems.',
    icon: ActivityIcon,
  },
] as const;
