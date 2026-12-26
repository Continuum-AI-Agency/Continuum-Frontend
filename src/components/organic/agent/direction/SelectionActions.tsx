import { useTranslations } from 'next-intl';
import { type CSSProperties, type RefObject, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { quote } from './directionReferences';
import { selectedPassage } from './useDirectionDom';

const ACTIONS = [
  { label: 'directionUxRewrite', brief: 'directionUxRewriteBrief' },
  { label: 'directionUxShorten', brief: 'directionUxShortenBrief' },
  { label: 'directionUxExpand', brief: 'directionUxExpandBrief' },
  { label: 'directionUxCreate', brief: 'directionUxCreateBrief' },
] as const;
const TOOLBAR_ROOM = 96;

type Passage = { text: string; style: CSSProperties };

function place(panel: HTMLElement, range: Range): CSSProperties {
  const box = panel.getBoundingClientRect();
  const at = range.getBoundingClientRect();
  return {
    left: box.left + 8,
    maxWidth: Math.max(box.width - 16, 200),
    ...(at.top > TOOLBAR_ROOM
      ? { bottom: window.innerHeight - at.top + 6 }
      : { top: Math.min(at.bottom + 6, window.innerHeight - TOOLBAR_ROOM) }),
  };
}

/** What to do with the words highlighted in a reply. Each action fills the composer. */
export function SelectionActions({
  panel,
  disabled,
  onPrepare,
}: {
  panel: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  onPrepare: (text: string) => void;
}) {
  const t = useTranslations('organic');
  const [passage, setPassage] = useState<Passage | null>(null);

  useEffect(() => {
    const control = new AbortController();
    const { signal } = control;
    const read = () => {
      const found = selectedPassage(panel.current);
      setPassage(
        found && panel.current
          ? { text: found.text, style: place(panel.current, found.range) }
          : null,
      );
    };
    document.addEventListener('selectionchange', read, { signal });
    document.addEventListener('scroll', read, { capture: true, passive: true, signal });
    window.addEventListener('resize', read, { signal });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') setPassage(null);
      },
      { signal },
    );
    return () => control.abort();
  }, [panel]);

  if (!passage) return null;
  return createPortal(
    <div
      role="toolbar"
      aria-label={t('directionUxSelection')}
      style={passage.style}
      className="fixed z-50 flex w-max flex-wrap gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {ACTIONS.map(({ label, brief }) => (
        <Button
          key={label}
          type="button"
          size="xs"
          variant="ghost"
          disabled={disabled}
          // Pressing a button would clear the highlight it is about to act on.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onPrepare(t(brief, { text: quote(passage.text) }));
            setPassage(null);
          }}
        >
          {t(label)}
        </Button>
      ))}
    </div>,
    document.body,
  );
}
