import { useEffect, useState } from 'react';
import { Button } from '@pickle-ui/react/button';
import { Text } from '@pickle-ui/react/text';
import { accentPopupReady, accentSelect } from '@/lib/commands';
import { useTransparentPage } from '@/lib/use-transparent-page';

declare global {
  interface Window {
    /**
     * Rust calls these directly. The popup never has the focus, and Windows
     * delays events to such a window.
     */
    __accentShow?: (accents: string[]) => void;
    __accentSel?: (index: number) => void;
  }
}

/** The accents of the held letter. The first ones come with the URL. */
export function AccentPopup({ initial }: { initial: string[] }) {
  const [accents, setAccents] = useState(initial);
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    window.__accentSel = setSelected;
    window.__accentShow = (accents) => {
      setAccents(accents);
      setSelected(0);
    };
    void accentPopupReady();

    return () => {
      delete window.__accentSel;
      delete window.__accentShow;
    };
  }, []);

  useTransparentPage();

  if (accents.length === 0) return null;

  return (
    <div className="fixed inset-0 flex gap-1 bg-popover p-1 shadow-[0_8px_24px_var(--app-shadow-strong)]">
      {accents.map((accent, index) => (
        <Button
          key={accent}
          aria-current={index === selected ? 'true' : undefined}
          aria-label={`Select ${accent}, shortcut ${index + 1}`}
          className="h-full flex-1 flex-col gap-0"
          variant={index === selected ? 'default' : 'ghost'}
          onClick={() => void accentSelect(accent)}
        >
          <Text as="span" variant="h3">
            {accent}
          </Text>
          <Text as="span" tone="muted" variant="small">
            {index + 1}
          </Text>
        </Button>
      ))}
    </div>
  );
}
