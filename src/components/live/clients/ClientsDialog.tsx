'use client';

// "Vista cliente dentro de Live" (stage 7): invite the brand's client to its Live by email, list
// who joined and who is still invited, revoke either. The invite is the brand team's own, with
// the role fixed to `client` on the Backend; a client then sees only what the agency marked for
// them — no actions, no internal costs, no team notes. Listing is an operator's; inviting and
// revoking an admin's or the owner's (`canManage`). A viewer's read is refused with `read_only`.
//
// Below, the weekly summary's Slack room (DigestSlackSection): where the Monday summary of Live is
// posted besides the email.

import type { LiveClient } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { MailWarning, UserRound } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { backendCode } from '../share/ShareDialog';
import { useInviteClient, useLiveClients, useRevokeClient } from './api';
import { DigestSlackSection } from './DigestSlackSection';

export type ClientsDialogProps = {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatDate(value: string | null, locale: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

function ClientRow({
  client,
  canManage,
  revoking,
  onRevoke,
}: {
  client: LiveClient;
  canManage: boolean;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const expires = formatDate(client.expiresAt, locale);
  return (
    <li
      className="flex items-center gap-2 text-xs"
      data-testid="live-client"
      data-kind={client.kind}
    >
      <UserRound className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        {client.email ?? t('live_clients_unknown_email')}
        {client.kind === 'invite' && expires ? (
          <span className="text-muted-foreground">
            {' '}
            · {t('live_clients_expires_on', { date: expires })}
          </span>
        ) : null}
      </span>
      {client.emailFailed ? (
        <MailWarning
          className="size-3.5 shrink-0 text-destructive"
          aria-label={t('live_clients_email_failed')}
        />
      ) : null}
      <Badge variant={client.kind === 'member' ? 'outline' : 'muted'} className="h-5 text-[10px]">
        {client.kind === 'member'
          ? t('live_clients_status_member')
          : t('live_clients_status_invite')}
      </Badge>
      {canManage ? (
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-xs"
          disabled={revoking}
          onClick={onRevoke}
          data-testid="live-client-revoke"
        >
          {client.kind === 'member' ? t('live_clients_remove') : t('live_clients_revoke')}
        </Button>
      ) : null}
    </li>
  );
}

export function ClientsDialog({ brandId, open, onOpenChange }: ClientsDialogProps) {
  const t = useTranslations('dashboard');
  const clients = useLiveClients(brandId, open);
  const invite = useInviteClient(brandId);
  const revoke = useRevokeClient(brandId);
  const emailId = useId();
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmail('');
    setNotice(null);
    setError(null);
  }, [open]);

  const readOnly = backendCode(clients.error) === 'read_only';
  const canManage = clients.data?.canManage === true;
  const list = clients.data?.clients ?? [];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) {
      setError(t('live_clients_invalid_email'));
      return;
    }
    setError(null);
    invite.mutate(address, {
      onSuccess: (response) => {
        setEmail('');
        setNotice(
          response.emailSent
            ? t('live_clients_invited', { email: address })
            : t('live_clients_invited_no_email', { email: address }),
        );
      },
      onError: (err) => {
        const code = backendCode(err);
        setError(
          code === 'read_only'
            ? t('live_clients_manage_only')
            : code === 'invite_throttled'
              ? t('live_clients_throttled')
              : t('live_clients_invite_failed'),
        );
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="live-clients-dialog">
        <DialogHeader>
          <DialogTitle>{t('live_clients_title')}</DialogTitle>
          <DialogDescription>{t('live_clients_description')}</DialogDescription>
        </DialogHeader>

        {readOnly ? (
          <p
            className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
            data-testid="live-clients-read-only"
          >
            {t('live_clients_read_only')}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {canManage ? (
              <form className="flex items-end gap-2" onSubmit={submit} noValidate>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <label htmlFor={emailId} className="text-xs font-medium">
                    {t('live_clients_email_label')}
                  </label>
                  <Input
                    id={emailId}
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={t('live_clients_email_placeholder')}
                    autoComplete="off"
                    data-testid="live-clients-email"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={invite.isPending || email.trim().length === 0}
                  data-testid="live-clients-invite"
                >
                  {invite.isPending ? t('live_clients_inviting') : t('live_clients_invite')}
                </Button>
              </form>
            ) : clients.isSuccess ? (
              <p className="text-xs text-muted-foreground" data-testid="live-clients-manage-only">
                {t('live_clients_manage_only')}
              </p>
            ) : null}
            {notice ? (
              <p className="text-xs text-muted-foreground" role="status">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            ) : null}

            <section className="flex flex-col gap-1.5">
              <h3 className="text-xs font-medium">{t('live_clients_existing')}</h3>
              {clients.isError ? (
                <p className="text-xs text-destructive" role="alert">
                  {t('live_clients_load_failed')}
                </p>
              ) : list.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t('live_clients_none')}</p>
              ) : (
                <ul className="flex flex-col gap-1" data-testid="live-clients-list">
                  {list.map((client) => (
                    <ClientRow
                      key={`${client.kind}:${client.id}`}
                      client={client}
                      canManage={canManage}
                      revoking={revoke.isPending && revoke.variables?.id === client.id}
                      onRevoke={() =>
                        revoke.mutate(
                          { id: client.id, kind: client.kind },
                          { onError: () => setError(t('live_clients_revoke_failed')) },
                        )
                      }
                    />
                  ))}
                </ul>
              )}
            </section>

            <DigestSlackSection brandId={brandId} enabled={open} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
