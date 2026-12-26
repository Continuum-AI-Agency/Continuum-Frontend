'use client';

import type { AdNamingSchemaConfig } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { updateBrandAdNamingSchemaAction } from '@/app/[locale]/(post-auth)/settings/actions';
import { Plus, Trash2 } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { trackSettingsChange } from '@/lib/settings/telemetry';

type AdNamingPlatform = 'meta' | 'google' | 'all';

type BrandAdNamingSectionProps = {
  brandId: string;
  platform?: AdNamingPlatform;
  initial: AdNamingSchemaConfig | null;
  canEdit: boolean;
};

// Field labels are edited in place, so each needs a stable key independent of
// its (mutable) value — hence the { id, value } wrapper rather than a raw
// string list keyed by index.
type FieldItem = { id: string; value: string };

function makeFieldItem(value: string): FieldItem {
  return { id: Math.random().toString(36).slice(2), value };
}

export function BrandAdNamingSection({
  brandId,
  platform = 'meta',
  initial,
  canEdit,
}: BrandAdNamingSectionProps) {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('settings');

  const { show } = useToast();
  const [isPending, startTransition] = useTransition();
  const [delimiter, setDelimiter] = useState(initial?.delimiter ?? '|');
  const [items, setItems] = useState<FieldItem[]>(() => (initial?.fields ?? []).map(makeFieldItem));

  const cleanedFields = items.map((item) => item.value.trim()).filter((value) => value.length > 0);
  const preview = cleanedFields.join(` ${delimiter} `);
  // A composite schema keeps one Save, live only once the schema differs from what is stored.
  const [saved, setSaved] = useState(() => ({
    delimiter: initial?.delimiter ?? '|',
    fields: (initial?.fields ?? []).join('\n'),
  }));
  const dirty = delimiter.trim() !== saved.delimiter || cleanedFields.join('\n') !== saved.fields;

  const updateItem = (id: string, value: string) =>
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, value } : item)));
  const addItem = () => setItems((prev) => [...prev, makeFieldItem('')]);
  const removeItem = (id: string) => setItems((prev) => prev.filter((item) => item.id !== id));

  const handleSave = () => {
    const trimmedDelimiter = delimiter.trim();
    if (!trimmedDelimiter) {
      show({
        title: tUi('m_421b305fec'),
        description: tUi('m_2f28df5895'),
        variant: 'error',
      });
      return;
    }
    if (cleanedFields.length === 0) {
      show({
        title: tUi('m_013237c994'),
        description: tUi('m_18ed0136b3'),
        variant: 'error',
      });
      return;
    }
    if (new Set(cleanedFields).size !== cleanedFields.length) {
      show({
        title: tUi('m_de132694be'),
        description: tUi('m_4bc0b0aa27'),
        variant: 'error',
      });
      return;
    }
    startTransition(async () => {
      try {
        await updateBrandAdNamingSchemaAction({
          brandId,
          platform,
          delimiter: trimmedDelimiter,
          fields: cleanedFields,
        });
        setSaved({ delimiter: trimmedDelimiter, fields: cleanedFields.join('\n') });
        trackSettingsChange('ad_naming_saved');
        show({
          title: tUi('m_2cf3538189'),
          description: tUi('m_fe3420b842'),
          variant: 'success',
        });
      } catch (error) {
        show({
          title: tUi('m_0a44446762'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_74ad99b35c'),
          variant: 'error',
        });
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{tUi('m_33d5902bfe')}</p>

      <div className="flex max-w-[160px] flex-col gap-1">
        <span className="text-xs font-medium text-muted-foreground">{tUi('m_5e96ff2a31')}</span>
        <Input
          value={delimiter}
          onChange={(event) => setDelimiter(event.target.value)}
          placeholder="|"
          disabled={!canEdit}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">{tUi('m_c6a4e5b1b3')}</span>
          <Button type="button" size="sm" variant="secondary" onClick={addItem} disabled={!canEdit}>
            <Plus />
            {tUi('m_8aff8a760d')}
          </Button>
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tUi('m_3ea516d924')}</p>
        ) : (
          items.map((item, index) => (
            <div key={item.id} className="flex items-center gap-2">
              <span className="w-5 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <Input
                value={item.value}
                onChange={(event) => updateItem(item.id, event.target.value)}
                placeholder={tUi('m_f4434a25ff')}
                className="flex-1"
                disabled={!canEdit}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => removeItem(item.id)}
                disabled={!canEdit}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 />
                {tUi('m_46d18a51ac')}
              </Button>
            </div>
          ))
        )}
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-muted-foreground">{tUi('m_f1fbb2b43d')}</span>
        <span className="font-mono text-sm text-muted-foreground">{preview || '—'}</span>
      </div>

      <div className="flex">
        <Button type="button" onClick={handleSave} disabled={isPending || !canEdit || !dirty}>
          {tUi('m_8afb295dc1')}
        </Button>
      </div>

      {!canEdit ? (
        <Alert className="border-warning/30 bg-warning/10">
          <AlertDescription className="text-warning">{tUi('m_3242952233')}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
