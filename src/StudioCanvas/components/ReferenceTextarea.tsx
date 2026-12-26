'use client';

import { useTranslations } from 'next-intl';
import { type ComponentProps, lazy, Suspense, useState } from 'react';
import { AtSign } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { mentionAt } from '../utils/referenceWiring';

// Keep library, search and asset loading out of every idle prompt editor.
const ReferencePicker = lazy(() => import('./ReferencePicker'));

export function ReferenceButton({ nodeId }: { nodeId: string }) {
  const t = useTranslations('studio');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => setOpen(true)}
      >
        <AtSign />
        {t('wireMentionTitle')}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <ReferencePicker nodeId={nodeId} onDone={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

export function ReferenceTextarea({
  nodeId,
  value,
  onValueChange,
  ...props
}: Omit<ComponentProps<'textarea'>, 'onChange' | 'value'> & {
  nodeId?: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const t = useTranslations('studio');
  const [anchor, setAnchor] = useState<{
    textarea: HTMLTextAreaElement;
    caret: number;
    draft: string;
  } | null>(null);
  return (
    <>
      <Textarea
        {...props}
        value={value}
        title={nodeId ? t('wireMentionHint') : props.title}
        onChange={(event) => {
          const textarea = event.currentTarget;
          const caret = textarea.selectionStart;
          if (
            nodeId &&
            mentionAt(textarea.value, caret) &&
            (event.nativeEvent as InputEvent).inputType === 'insertText'
          ) {
            const draft = textarea.value.slice(0, caret - 1) + textarea.value.slice(caret);
            setAnchor({ textarea, caret: caret - 1, draft });
            return;
          }
          onValueChange(textarea.value);
        }}
      />
      {nodeId && anchor && (
        <Suspense fallback={null}>
          <ReferencePicker
            nodeId={nodeId}
            inline
            onDone={(label) => {
              const { textarea, caret, draft } = anchor;
              setAnchor(null);
              const token = label ? `@${label.replace(/\s+/g, ' ').trim()} ` : '';
              if (token && value === draft)
                onValueChange(draft.slice(0, caret) + token + draft.slice(caret));
              requestAnimationFrame(() => {
                textarea.focus();
                textarea.setSelectionRange(caret + token.length, caret + token.length);
              });
            }}
          />
        </Suspense>
      )}
    </>
  );
}
