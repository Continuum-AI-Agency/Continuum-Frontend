import type { CanvasPublishingAsset, PaidCanvasAdCreateResponse } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUiErrorMessage } from '@/i18n/errors';
import { publishingApi, waitingForPaidApproval } from './publishingApi';

type Preview = Extract<PaidCanvasAdCreateResponse, { mode: 'preview' }>;
type Props = {
  brandId: string;
  adAccountId: string;
  campaignId: string;
  adsetId: string;
  asset: CanvasPublishingAsset;
  onReceipt: (result: Exclude<PaidCanvasAdCreateResponse, Preview>) => void;
};

export function CreatePausedAd({ onReceipt, ...target }: Props) {
  const t = useTranslations('studio');
  const describeError = useUiErrorMessage();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [primaryText, setPrimaryText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [leadFormId, setLeadFormId] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const identity = {
        ...target,
        name,
        primaryText,
        linkUrl: linkUrl.trim() || undefined,
        leadFormId: leadFormId.trim() || undefined,
      };
      const result = await publishingApi.createPausedAd(
        preview
          ? {
              ...identity,
              asset: { ...target.asset, versionId: preview.versionId },
              mode: 'confirm',
              confirmToken: preview.confirmToken,
            }
          : { ...identity, mode: 'preview' },
      );
      if (result.mode === 'preview') setPreview(result);
      else {
        onReceipt(result);
        setPreview(undefined);
        setOpen(false);
      }
    } catch (err) {
      if (preview?.requiresApproval && waitingForPaidApproval(err)) {
        setError(t('paidAdminRequired'));
        return;
      }
      setPreview(undefined);
      setError(describeError(err));
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <Button
        className="nodrag h-8 shrink-0 text-xs"
        variant="outline"
        onClick={() => setOpen(true)}
      >
        {t('pausedCreate')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) {
            setOpen(next);
            setPreview(undefined);
            setError('');
          }
        }}
      >
        <DialogContent className="nodrag nopan nowheel">
          <DialogHeader>
            <DialogTitle>{t('pausedCreate')}</DialogTitle>
            <DialogDescription>
              {t('pausedAdDestination', {
                account: target.adAccountId,
                campaign: target.campaignId,
                adset: target.adsetId,
              })}
            </DialogDescription>
          </DialogHeader>
          <fieldset
            disabled={pending}
            onChange={() => setPreview(undefined)}
            className="grid gap-3"
          >
            <Label className="grid gap-1.5">
              {t('pausedAdName')}
              <Input
                required
                maxLength={400}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Label>
            <Label className="grid gap-1.5">
              {t('pausedAdText')}
              <textarea
                className="w-full rounded-md border p-2"
                required
                maxLength={2200}
                value={primaryText}
                onChange={(e) => setPrimaryText(e.target.value)}
              />
            </Label>
            <Label className="grid gap-1.5">
              {t('pausedAdLink')}
              <Input type="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
            </Label>
            <Label className="grid gap-1.5">
              {t('pausedAdForm')}
              <Input
                inputMode="numeric"
                value={leadFormId}
                onChange={(e) => setLeadFormId(e.target.value)}
              />
            </Label>
          </fieldset>
          {preview && (
            <div className="break-words rounded-md bg-muted p-3" role="status">
              {t('pausedAdReview', {
                page: preview.pageId,
                instagram: preview.instagramId ?? '—',
                destination: preview.destination,
                version: preview.versionId,
              })}
              {preview.requiresApproval && (
                <p>
                  {t('paidAdminRequired')} · …{preview.confirmToken.slice(-6)} ·{' '}
                  {new Date(preview.expiresAt).toLocaleTimeString()}
                </p>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              disabled={pending || !name.trim() || !primaryText.trim()}
              onClick={(e) => {
                if (e.detail < 2) void submit();
              }}
            >
              {pending
                ? t('working_5474eef8')
                : preview
                  ? t('pausedAdConfirm')
                  : t('pausedAdPreview')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
