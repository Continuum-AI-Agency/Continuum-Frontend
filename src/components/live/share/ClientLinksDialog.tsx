'use client';

// "Enlace para el cliente" (stage 7): a read-only link to this canvas, without an account, that
// always expires (7, 30 or 90 days) and can be revoked. It shows only what the client may see —
// the Backend freezes only client-marked, client-safe modules. The dialog creates a link, copies
// it, and lists the canvas's links with their status and expiry, each revocable while active.
//
// Creating, listing and revoking are an operator's (or above). A viewer's list read is refused
// with `read_only`; the dialog then says so and keeps its actions disabled.

import type { LiveClientLink } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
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
import { useClientLinks, useCreateClientLink, useRevokeClientLink } from './api';
import { backendCode, shareUrl } from './ShareDialog';

export const CLIENT_LINK_DAYS = [7, 30, 90] as const;
export type ClientLinkDays = (typeof CLIENT_LINK_DAYS)[number];

export type ClientLinksDialogProps = {
  brandId: string;
  canvasId: string;
  canvasName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** False when the host already knows the person only reads (a viewer). */
  canShare?: boolean;
};

function formatDate(value: string | undefined, locale: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function LinkRow({
  link,
  disabled,
  revoking,
  onRevoke,
}: {
  link: LiveClientLink;
  disabled: boolean;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const expires = formatDate(link.snapshot.expiresAt, locale);
  const status = {
    active: t('live_client_links_status_active'),
    expired: t('live_client_links_status_expired'),
    revoked: t('live_client_links_status_revoked'),
  }[link.status];
  const when =
    expires === null
      ? null
      : link.status === 'active'
        ? t('live_client_links_expires_on', { date: expires })
        : t('live_client_links_expired_on', { date: expires });
  return (
    <li
      className="flex items-center gap-2 text-xs"
      data-testid="live-client-link"
      data-status={link.status}
    >
      <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        {t('live_client_links_created_on', {
          date: formatDate(link.snapshot.frozenAt, locale) ?? '',
        })}
        {when ? <span className="text-muted-foreground"> · {when}</span> : null}
      </span>
      <Badge variant={link.status === 'active' ? 'outline' : 'muted'} className="h-5 text-[10px]">
        {status}
      </Badge>
      {link.status === 'active' ? (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            aria-label={t('live_client_links_copy')}
            onClick={() => void copyText(shareUrl(link.sharePath)).then(setCopied)}
            data-testid="live-client-link-copy"
          >
            {copied ? <Check /> : <Copy />}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            disabled={disabled || revoking}
            onClick={onRevoke}
            data-testid="live-client-link-revoke"
          >
            {t('live_client_links_revoke')}
          </Button>
        </>
      ) : null}
    </li>
  );
}

export function ClientLinksDialog({
  brandId,
  canvasId,
  canvasName,
  open,
  onOpenChange,
  canShare = true,
}: ClientLinksDialogProps) {
  const t = useTranslations('dashboard');
  const links = useClientLinks(brandId, canvasId, open && canShare);
  const create = useCreateClientLink(brandId, canvasId);
  const revoke = useRevokeClientLink(brandId, canvasId);
  const [days, setDays] = useState<ClientLinkDays>(30);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLink(null);
    setCopied(false);
    setError(null);
  }, [open]);

  const readOnly = !canShare || backendCode(links.error) === 'read_only';
  const loadFailed = links.isError && !readOnly;

  const submit = () => {
    setError(null);
    setCopied(false);
    create.mutate(days, {
      onSuccess: (response) => setLink(shareUrl(response.sharePath)),
      onError: (err) => {
        const code = backendCode(err);
        setError(
          code === 'nothing_to_share'
            ? t('live_client_links_nothing')
            : code === 'read_only'
              ? t('live_client_links_read_only')
              : t('live_client_links_failed'),
        );
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="live-client-links-dialog">
        <DialogHeader>
          <DialogTitle>{t('live_client_links_title')}</DialogTitle>
          <DialogDescription>
            {canvasName} — {t('live_client_links_description')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {readOnly ? (
            <p
              className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
              data-testid="live-client-links-read-only"
            >
              {t('live_client_links_read_only')}
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">{t('live_client_links_expiry')}</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              aria-label={t('live_client_links_expiry')}
              value={String(days)}
              onValueChange={(value) => {
                const next: string = value;
                const choice = CLIENT_LINK_DAYS.find((candidate) => String(candidate) === next);
                if (choice) setDays(choice);
              }}
            >
              {CLIENT_LINK_DAYS.map((choice) => (
                <ToggleGroupItem
                  key={choice}
                  value={String(choice)}
                  disabled={readOnly}
                  data-testid={`live-client-links-days-${choice}`}
                >
                  {t('live_client_links_days', { count: choice })}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {link ? (
            <div className="flex items-center gap-2" data-testid="live-client-links-created">
              <Input
                readOnly
                value={link}
                aria-label={t('live_client_links_link_label')}
                className="font-mono text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copyText(link).then(setCopied)}
                data-testid="live-client-links-copy"
              >
                {copied ? <Check /> : <Copy />}
                {copied ? t('live_client_links_copied') : t('live_client_links_copy')}
              </Button>
            </div>
          ) : null}
          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          {readOnly ? null : (
            <section className="flex flex-col gap-1.5">
              <h3 className="text-xs font-medium">{t('live_client_links_existing')}</h3>
              {loadFailed ? (
                <p className="text-xs text-destructive" role="alert">
                  {t('live_client_links_load_failed')}
                </p>
              ) : (links.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">{t('live_client_links_none')}</p>
              ) : (
                <ul className="flex flex-col gap-1" data-testid="live-client-links-list">
                  {(links.data ?? []).map((item) => (
                    <LinkRow
                      key={item.snapshot.id}
                      link={item}
                      disabled={readOnly}
                      revoking={revoke.isPending && revoke.variables === item.snapshot.id}
                      onRevoke={() =>
                        revoke.mutate(item.snapshot.id, {
                          onError: () => setError(t('live_client_links_revoke_failed')),
                        })
                      }
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <DialogFooter>
          <Button
            onClick={submit}
            disabled={readOnly || create.isPending}
            data-testid="live-client-links-create"
          >
            {create.isPending ? t('live_client_links_creating') : t('live_client_links_create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
