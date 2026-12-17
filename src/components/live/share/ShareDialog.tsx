'use client';

// F39 — "cualquier Canvas se puede compartir como link de solo lectura … El snapshot congela los
// datos con fecha y hora y respeta la vista cliente."
//
// Creates a snapshot of a canvas (when it expires), shows the link to copy, and lists the canvas's
// links with a switch to turn each one off. One way of writing for everyone (owner decision): the
// link draws every module as written, so the dialog asks for no audience and no explanation level.

import type { LiveSnapshot } from '@continuum/contracts';
import { useEffect, useState } from 'react';
import { Check, Copy, Link2 } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ApiError } from '@/lib/api/errors';
import { useCreateSnapshot, useRevokeSnapshot, useSnapshots } from './api';
import { formatWhen, type ShareCopy, useShareCopy, useShareLocale } from './copy';

const EXPIRY_CHOICES = ['7', '30', '90', 'never'] as const;
type ExpiryChoice = (typeof EXPIRY_CHOICES)[number];

/** The absolute link a person copies: this origin and the snapshot path (URLs carry no locale). */
export function shareUrl(
  sharePath: string,
  origin = typeof window === 'undefined' ? '' : window.location.origin,
): string {
  return `${origin}${sharePath}`;
}

/** The Backend's own refusal code (`{error: 'nothing_to_share'}`), when it sent one. */
export function backendCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const said = error.payload?.error;
  return typeof said === 'string' ? said : (error.code ?? null);
}

function snapshotState(snapshot: LiveSnapshot, now: number, copy: ShareCopy): string | null {
  if (snapshot.revoked) return copy.shareRevoked;
  if (snapshot.expiresAt && Date.parse(snapshot.expiresAt) <= now) return copy.shareExpired;
  return null;
}

export type ShareDialogProps = {
  brandId: string;
  canvasId: string;
  canvasName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ShareDialog({
  brandId,
  canvasId,
  canvasName,
  open,
  onOpenChange,
}: ShareDialogProps) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const snapshots = useSnapshots(brandId, open);
  const create = useCreateSnapshot(brandId);
  const revoke = useRevokeSnapshot(brandId);
  const [expiry, setExpiry] = useState<ExpiryChoice>('30');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLink(null);
    setCopied(false);
    setError(null);
  }, [open]);

  const mine = (snapshots.data ?? []).filter((snapshot) => snapshot.canvasId === canvasId);
  const now = Date.now();

  const submit = () => {
    setError(null);
    create.mutate(
      {
        canvasId,
        ...(expiry === 'never' ? {} : { expiresInDays: Number(expiry) }),
      },
      {
        onSuccess: (response) => setLink(shareUrl(response.sharePath)),
        onError: (err) =>
          setError(backendCode(err) === 'nothing_to_share' ? copy.shareNothing : copy.shareFailed),
      },
    );
  };
  const copyLink = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="live-share-dialog">
        <DialogHeader>
          <DialogTitle>{copy.shareTitle}</DialogTitle>
          <DialogDescription>
            {canvasName} — {copy.shareDescription}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">{copy.shareExpiry}</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              aria-label={copy.shareExpiry}
              value={expiry}
              onValueChange={(value) => {
                const next: string = value;
                const choice = EXPIRY_CHOICES.find((candidate) => candidate === next);
                if (choice) setExpiry(choice);
              }}
            >
              {EXPIRY_CHOICES.map((choice) => (
                <ToggleGroupItem key={choice} value={choice}>
                  {choice === 'never'
                    ? copy.shareExpiryNever
                    : copy.shareExpiryDays(Number(choice))}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {link ? (
            <div className="flex items-center gap-2" data-testid="live-share-link">
              <Input
                readOnly
                value={link}
                aria-label={copy.shareCreated}
                className="font-mono text-xs"
              />
              <Button variant="outline" size="sm" onClick={() => void copyLink(link)}>
                {copied ? <Check /> : <Copy />}
                {copied ? copy.shareCopied : copy.shareCopy}
              </Button>
            </div>
          ) : null}
          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium">{copy.shareExisting}</h3>
            {mine.length === 0 ? (
              <p className="text-xs text-muted-foreground">{copy.shareNone}</p>
            ) : (
              <ul className="flex flex-col gap-1" data-testid="live-share-list">
                {mine.map((snapshot) => {
                  const state = snapshotState(snapshot, now, copy);
                  return (
                    <li key={snapshot.id} className="flex items-center gap-2 text-xs">
                      <Link2
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {copy.frozenAt(formatWhen(snapshot.frozenAt, locale))}
                      </span>
                      {state ? (
                        <Badge variant="muted" className="h-5 text-[10px]">
                          {state}
                        </Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs"
                          disabled={revoke.isPending}
                          onClick={() => revoke.mutate(snapshot.id)}
                          data-testid="live-share-revoke"
                        >
                          {copy.shareRevoke}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <DialogFooter>
          <Button onClick={submit} disabled={create.isPending} data-testid="live-share-create">
            {copy.shareCreate}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
