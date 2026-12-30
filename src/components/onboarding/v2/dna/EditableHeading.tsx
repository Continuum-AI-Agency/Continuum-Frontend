import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Input } from '@/components/ui/input';

type EditableHeadingProps = {
  value: string;
  placeholder?: string;
  onCommit: (next: string) => void;
};

export function EditableHeading({ value, placeholder, onCommit }: EditableHeadingProps) {
  const tUi = useTranslations('onboarding');

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className="text-left text-xl font-bold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {value || (
          <span className="text-muted-foreground">{placeholder ?? tUi('m_621521f9a8')}</span>
        )}
      </button>
    );
  }

  return (
    <Input
      autoFocus
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        setEditing(false);
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setEditing(false);
          setDraft(value);
        } else if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
      }}
      className="h-9 max-w-[260px] text-xl font-bold text-foreground"
    />
  );
}
