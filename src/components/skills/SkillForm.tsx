'use client';

import type { Skill, SkillSurface } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { createBrandSkill, updateBrandSkill } from '@/lib/organic/skills';

type Props = {
  brandId: string;
  // A Skill -> edit it in place; null/undefined -> create a new one.
  initial?: Skill | null;
  // Prefills a new skill, e.g. from a library skill the brand wants to adapt.
  seed?: Pick<Skill, 'name' | 'surface' | 'description' | 'directives' | 'tags'> | null;
  onCancelAction: () => void;
  onSavedAction: (skill: Skill) => void;
};

const parseTags = (raw: string): string[] =>
  raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 20);

// Create/edit form for a brand skill. Saves straight to the database via the
// brand-skill endpoints; library templates are never edited here, only copied.
// Ctrl/Cmd+Enter saves and Escape cancels.
export function SkillForm({ brandId, initial, seed, onCancelAction, onSavedAction }: Props) {
  const uiText = useTranslations('common');
  const id = useId();
  const start = initial ?? seed;
  const [name, setName] = useState(start?.name ?? '');
  const [surface, setSurface] = useState<SkillSurface>(start?.surface ?? 'both');
  const [description, setDescription] = useState(start?.description ?? '');
  const [directives, setDirectives] = useState(start?.directives ?? '');
  const [tags, setTags] = useState((start?.tags ?? []).join(', '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = name.trim().length > 0 && directives.trim().length > 0 && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const fields = {
      name: name.trim(),
      surface,
      description: description.trim() || null,
      directives: directives.trim(),
      tags: parseTags(tags),
    };
    try {
      onSavedAction(
        initial
          ? await updateBrandSkill(initial.id, fields)
          : await createBrandSkill({ brandId, kind: 'creative_direction', ...fields }),
      );
    } catch {
      setError(uiText('m_c8ae308dca'));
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
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>{uiText('skill_name_0fbb6f4')}</FieldLabel>
            <Input
              id={`${id}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              autoFocus
            />
          </Field>
          <Field>
            <FieldLabel id={`${id}-surface`}>{uiText('skillSurface')}</FieldLabel>
            <ToggleGroup
              aria-labelledby={`${id}-surface`}
              variant="outline"
              spacing={0}
              value={surface}
              onValueChange={(next) => next && setSurface(next as SkillSurface)}
            >
              <ToggleGroupItem value="copy">{uiText('copy_e21f935')}</ToggleGroupItem>
              <ToggleGroupItem value="visual">{uiText('m_770d690e6d')}</ToggleGroupItem>
              <ToggleGroupItem value="both">{uiText('m_1f46983828')}</ToggleGroupItem>
            </ToggleGroup>
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor={`${id}-description`}>{uiText('m_3a8b3a62e7')}</FieldLabel>
          <Input
            id={`${id}-description`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={uiText('m_b468afcf87')}
            maxLength={500}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor={`${id}-directives`}>{uiText('skill_directives_39e7b80')}</FieldLabel>
          <Textarea
            id={`${id}-directives`}
            value={directives}
            onChange={(e) => setDirectives(e.target.value)}
            className="max-h-96 min-h-40 font-mono text-sm leading-6"
          />
          <FieldDescription>{uiText('m_65cb8a1c46')}</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor={`${id}-tags`}>{uiText('m_3e2d447dae')}</FieldLabel>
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
          {initial ? uiText('save_changes_dd0ae7a') : uiText('m_f7fc4f0889')}
        </Button>
      </div>
    </form>
  );
}