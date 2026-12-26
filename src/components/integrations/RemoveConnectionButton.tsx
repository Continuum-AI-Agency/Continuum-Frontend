'use client';

import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { Spinner, Trash2 } from '@/components/icons';
import type { PlatformKey } from '@/components/onboarding/platforms';
import { PLATFORM_LABELS } from '@/components/settings/shell/platformIcons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { useRouter } from '@/i18n/navigation';
import {
  type AffectedDraft,
  type DisconnectPreview,
  disconnectConnection,
  fetchDisconnectPreview,
} from '@/lib/api/integrations';
import { summarizeAffectedDrafts } from '@/lib/integrations/disconnectDrafts';

type RemoveConnectionButtonProps = {
  integrationId: string;
  integrationLabel: string;
};

function platformLabel(platform: string | null): string | null {
  if (!platform) return null;
  return PLATFORM_LABELS[platform as PlatformKey] ?? platform;
}

function AffectedDraftRow({ draft }: { draft: AffectedDraft }) {
  const uiText = useTranslations('common');
  const locale = useLocale();
  const when = draft.scheduledDate ? new Date(draft.scheduledDate) : null;
  const details = [
    platformLabel(draft.platform),
    when && !Number.isNaN(when.getTime())
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(when)
      : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <li className="flex items-baseline justify-between gap-3" data-draft-id={draft.id}>
      <span className="min-w-0">
        <span className="block truncate text-foreground">
          {draft.title ?? uiText('disconnectDraftUntitled')}
        </span>
        {details.length > 0 ? (
          <span className="block truncate text-xs">{details.join(' · ')}</span>
        ) : null}
      </span>
      <span
        className={
          draft.relinksTo ? 'shrink-0 text-xs' : 'shrink-0 text-xs font-medium text-foreground'
        }
      >
        {draft.relinksTo
          ? uiText('disconnectDraftRelinks')
          : uiText('disconnectDraftStaysUnlinked')}
      </span>
    </li>
  );
}

/** The unpublished drafts the login carries, and which of them land on another login. */
function AffectedDrafts({ preview }: { preview: DisconnectPreview }) {
  const uiText = useTranslations('common');
  const summary = summarizeAffectedDrafts(preview.affectedDrafts);
  if (summary.total === 0) return null;

  return (
    <div className="mt-3 space-y-2 border-t border-border/60 pt-3" data-testid="affected-drafts">
      <p className="text-foreground">
        {uiText('disconnectDraftsHeading', { count: summary.total })}
      </p>
      <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
        {summary.shown.map((draft) => (
          <AffectedDraftRow key={draft.id} draft={draft} />
        ))}
      </ul>
      {summary.hiddenCount > 0 ? (
        <p className="text-xs">{uiText('disconnectDraftsMore', { count: summary.hiddenCount })}</p>
      ) : null}
      <p>{uiText('relinkDraftsNotice')}</p>
      {summary.relinkCount > 0 ? (
        <p>{uiText('disconnectDraftsRelinkCount', { count: summary.relinkCount })}</p>
      ) : null}
      {summary.unlinkedCount > 0 ? (
        <p className="text-foreground">
          {uiText('disconnectDraftsUnlinkedCount', { count: summary.unlinkedCount })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Removing a connection is not reversible and reaches past the person doing it —
 * every brand they shared it with loses access at the same moment. So the blast
 * radius is loaded and shown before the confirm, never described in the
 * abstract: the brands, the queued posts, and every unpublished draft, saying
 * which re-link to another login (a duplicate login) and which are left unlinked.
 */
export function RemoveConnectionButton({
  integrationId,
  integrationLabel,
}: RemoveConnectionButtonProps) {
  const getUiErrorMessage = useUiErrorMessage();

  const uiText = useTranslations('common');
  const router = useRouter();
  const { show } = useToast();
  const [open, setOpen] = React.useState(false);
  const [preview, setPreview] = React.useState<DisconnectPreview | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [isRemoving, setIsRemoving] = React.useState(false);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setPreview(null);
    setPreviewError(null);
    fetchDisconnectPreview(integrationId)
      .then(setPreview)
      .catch((error: unknown) => setPreviewError(getUiErrorMessage(error)));
  };

  const handleRemove = async () => {
    setIsRemoving(true);
    try {
      const result = await disconnectConnection(integrationId);
      const pulledFrom =
        result.brandsRevoked.length > 0
          ? uiText('m_b1d4268c34', { brands: result.brandsRevoked.join(', ') })
          : '';
      const unscheduled =
        result.postsDetached > 0 ? uiText('m_f8644a8c95', { count: result.postsDetached }) : '';
      const relinked =
        result.draftsRelinked > 0
          ? uiText('disconnectDraftsRelinkedToast', { count: result.draftsRelinked })
          : '';
      show({
        title: uiText('m_144e7d8a58'),
        description: `${uiText('m_df2c56ca7e', {
          v0: String(integrationLabel),
          v1: String(pulledFrom),
          v2: String(unscheduled),
        })}${relinked}`,
      });
      router.refresh();
    } catch (error) {
      show({
        title: uiText('m_fa6d579605'),
        description: getUiErrorMessage(error),
        variant: 'error',
      });
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={isRemoving}
            className="text-muted-foreground hover:text-destructive"
          >
            {isRemoving ? (
              <Spinner className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            {uiText('remove_c3812fc')}
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {uiText('m_1680e3e257')}
            {integrationLabel}?
          </AlertDialogTitle>
          <AlertDialogDescription>{uiText('m_3034b39084')}</AlertDialogDescription>
        </AlertDialogHeader>

        <div className="text-sm text-muted-foreground">
          {previewError ? (
            <p className="text-destructive">
              {uiText('m_aa0faba6af')}
              {previewError}
            </p>
          ) : preview ? (
            <ul className="flex flex-col gap-1.5">
              <li>{uiText('m_32accb3e5e', { count: preview.accountCount })}</li>
              <li>
                {preview.brands.length > 0 ? (
                  <>
                    {uiText('m_c148a40349')}{' '}
                    <span className="text-foreground">
                      {preview.brands.map((brand) => brand.name).join(', ')}
                    </span>
                    .
                  </>
                ) : (
                  uiText('m_d9d0805dc9')
                )}
              </li>
              {preview.queuedPostCount > 0 ? (
                <li className="text-foreground">
                  {uiText('m_d4cc24bb3d', { count: preview.queuedPostCount })}
                </li>
              ) : null}
              {preview.isDuplicateLogin ? <li>{uiText('disconnectDuplicateLoginNote')}</li> : null}
            </ul>
          ) : (
            <p>{uiText('m_cebab3efa8')}</p>
          )}
          {preview ? <AffectedDrafts preview={preview} /> : null}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>{uiText('keep_connection_2640513')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={!preview}
            onClick={() => void handleRemove()}
          >
            {uiText('m_7312a31a2c')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
