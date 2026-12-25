'use client';

// The asset's name in the detail header, renamed in place: the pencil opens a field, Enter or
// leaving it saves, Escape puts the old name back.

import { MAX_ASSET_NAME_LENGTH, type MediaAsset, type RenameAssetResult } from '@continuum/contracts';
import { Loader2Icon, PencilIcon } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { renameAssetOperation } from '@/lib/library/creativeOperations';
import { useLibraryAccess } from '@/lib/library/useBrandRole';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export function AssetName({
  asset,
  onRenamed,
}: {
  asset: MediaAsset;
  onRenamed: (renamed: RenameAssetResult) => void;
}) {
  const translateUi = useUiTranslations('library');
  const uiErrorText = useUiErrorMessage();
  const toast = useToast();
  const { canEdit } = useLibraryAccess(asset.brandId, { assetId: asset.id });
  const shown = asset.title ?? asset.fileName;
  // null while the name is only being read.
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Enter saves and leaving the field saves too: one edit is one save. After a refusal, leaving
  // does not send it again; Enter or another edit does.
  const settled = useRef(false);

  const stop = () => {
    settled.current = true;
    setDraft(null);
  };

  const save = async () => {
    if (settled.current || draft === null) return;
    const name = draft.trim();
    if (!name || name === shown) return stop();
    settled.current = true;
    setSaving(true);
    try {
      onRenamed(
        await renameAssetOperation(createSupabaseBrowserClient(), {
          brandId: asset.brandId,
          assetId: asset.id,
          name,
        }),
      );
      setDraft(null);
    } catch (error) {
      // The typed name stays in the field, ready to try again.
      toast.show({
        title: translateUi('rename_failed'),
        description: uiErrorText(error),
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-w-0 items-center gap-1">
      {/* The dialog is named by this title in both states. */}
      <DialogTitle
        className={draft === null ? 'truncate text-sm font-medium' : 'sr-only'}
        title={shown}
      >
        {shown}
      </DialogTitle>
      {draft === null ? (
        canEdit ? (
          <button
            type="button"
            data-testid="asset-rename"
            aria-label={translateUi('rename_asset')}
            title={translateUi('rename_asset')}
            onClick={() => {
              settled.current = false;
              setDraft(shown);
            }}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PencilIcon className="size-3.5" />
          </button>
        ) : null
      ) : (
        <>
          <Input
            autoFocus
            data-testid="asset-rename-input"
            aria-label={translateUi('asset_name')}
            value={draft}
            maxLength={MAX_ASSET_NAME_LENGTH}
            readOnly={saving}
            className="h-7 w-72 max-w-full text-sm"
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              settled.current = false;
              setDraft(event.target.value);
            }}
            onBlur={() => void save()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (saving) return;
                settled.current = false;
                void save();
              } else if (event.key === 'Escape') {
                // Escape leaves the field, not the dialog around it.
                event.preventDefault();
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                stop();
              }
            }}
          />
          {saving ? (
            <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
          ) : null}
        </>
      )}
    </div>
  );
}
