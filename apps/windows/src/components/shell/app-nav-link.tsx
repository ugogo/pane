import { Link } from '@tanstack/react-router';
import { Text } from '@pickle-ui/react/text';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export function AppNavLink({
  to,
  active,
  icon: Icon,
  label,
}: {
  to: string;
  active: boolean;
  icon: LucideIcon;
  label: string;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm no-underline max-md:scroll-mx-10 max-md:min-w-max md:min-w-0',
        active
          ? 'bg-foreground/10 text-foreground'
          : 'text-foreground/62 hover:bg-foreground/8 hover:text-foreground active:bg-foreground/12',
      )}
    >
      <Icon aria-hidden className="shrink-0" size={16} />
      <Text as="span">{label}</Text>
    </Link>
  );
}
