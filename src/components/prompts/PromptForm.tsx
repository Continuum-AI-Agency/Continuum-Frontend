'use client';

import type { Prompt } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { createBrandPrompt, updateBrandPrompt } from '@/lib/organic/prompts-api';

type Props = {
  brandId: string;
  // null/undefined -> create a new prompt; a Prompt -> edit it in place.
  initial?: Prompt | null;
  onCancelAction: () => void;
  onSavedAction: (prompt: Prompt) => void;
};

const parseTags = (raw: string): string[] =>
  raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 20);

// Create/edit form for a brand prompt. Saves straight to the database via the
// brand-prompt endpoints, laid out like SkillForm so the two feel identical.
// Ctrl/Cmd+Enter saves and Escape cancels.
export function PromptForm({ brandId, initial, onCancelAction, onSavedAction }: Props) {
  const uiText = useTranslations('common');
  const id = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [tags, setTags] = useState((initial?.tags ?? []).join(', '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = name.trim().length > 0 && body.trim().length > 0 && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      body: body.trim(),
      category: category.trim() || undefined,
      tags: parseTags(tags),
    };
    try {
      onSavedAction(
        initial
          ? await updateBrandPrompt(initial.id, payload)
          : await createBrandPrompt({ brandId, ...payload }),
      );
    } catch (err) {
      // The backend answers a duplicate name with a real 409, so say the useful thing
      // rather than a generic failure.
      const conflict = err instanceof Error && /409|name_conflict/i.test(err.message);
      setError(
        conflict ? uiText('m_69cf1c5322', { v0: String(name.trim()) }) : uiText('m_825d418b35'),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancelAction();
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save();
      }}
    >
      <FieldGroup className="gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>{uiText('m_b180cb61ee')}</FieldLabel>
            <Input
              id={`${id}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              autoFocus
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-category`}>{uiText('m_206c088461')}</FieldLabel>
            <Input
              id={`${id}-category`}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder={uiText('m_577f123ae4')}
              maxLength={80}
            />
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor={`${id}-description`}>{uiText('m_ce37cd809e')}</FieldLabel>
          <Input
            id={`${id}-description`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={uiText('m_b468afcf87')}
            maxLength={500}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor={`${id}-body`}>{uiText('m_c38029934e')}</FieldLabel>
          <Textarea
            id={`${id}-body`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="max-h-96 min-h-40 font-mono text-sm leading-6"
          />
          <FieldDescription>{uiText('m_14af6fa9c9')}</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor={`${id}-tags`}>{uiText('m_a64d214977')}</FieldLabel>
          <Input
            id={`${id}-tags`}
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder={uiText('m_8c7e01ee22')}
          />
        </Field>
      </FieldGroup>

      {error && <FieldError>{error}</FieldError>}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelAction}>
          {uiText('cancel_19766ed')}
        </Button>
        <Button type="submit" size="sm" disabled={!canSave} aria-busy={saving || undefined}>
          {saving && <Spinner className="h-3.5 w-3.5 animate-spin" />}
          {initial ? uiText('save_changes_dd0ae7a') : uiText('m_c2d17a8fdc')}
        </Button>
      </div>
    </form>
  );
}