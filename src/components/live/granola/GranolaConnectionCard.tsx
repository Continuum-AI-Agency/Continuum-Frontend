'use client';

// A person's own Granola (every user, not only Continuum staff): paste a personal API key, see
// whether it works, change it, disconnect. Granola has no OAuth for its API, so the key is the
// connection; the Backend checks it with Granola, keeps it in Vault and shows its last 4 only.
// A key Granola stops accepting turns the card to "needs attention" with the reason and the form
// to paste a new one. Shown in Settings → connections and above the picker's "Mine".

import {
  GRANOLA_CONNECT_ERRORS,
  GRANOLA_USER_CONSENT_VERSION,
  type GranolaConnection,
} from '@continuum/contracts';
import { TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { type MyGranolaApi, myGranolaApi } from './api';
import { type GranolaMineCopy, granolaCopy, useGranolaLocale } from './copy';

/** Granola's key prefix — a format hint, not copy. */
const KEY_PLACEHOLDER = 'grn_…';

export type GranolaConnectionCardProps = {
  /** Tests pass their own; the page uses the Backend. */
  api?: MyGranolaApi;
  /** Told whenever the connection changes (connected, replaced, disconnected). */
  onChange?: (connection: GranolaConnection | null) => void;
  className?: string;
};

type Load =
  | { kind: 'loading' }
  | { kind: 'not_deployed' }
  | { kind: 'failed' }
  | { kind: 'ready'; connection: GranolaConnection | null };

/** The sentence for a refused connect, from the Backend's error code. */
export function connectErrorOf(err: unknown, copy: GranolaMineCopy): string {
  if (!(err instanceof ApiError)) return copy.errors.generic;
  const code = err.payload?.error;
  if (code === GRANOLA_CONNECT_ERRORS.keyFormat) return copy.errors.keyFormat;
  if (code === GRANOLA_CONNECT_ERRORS.keyInvalid || code === 'granola_key_refused')
    return copy.errors.keyInvalid;
  if (code === GRANOLA_CONNECT_ERRORS.noApiAccess) return copy.errors.noApiAccess;
  if (code === GRANOLA_CONNECT_ERRORS.consentOutdated) return copy.errors.consentOutdated;
  if (code === 'granola_folder_not_found') return copy.errors.folderNotFound;
  if (code === 'granola_unavailable') return copy.errors.unavailable;
  return copy.errors.generic;
}

function day(iso: string, locale: 'es' | 'en'): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleString(locale === 'es' ? 'es-MX' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function GranolaConnectionCard({
  api = myGranolaApi,
  onChange,
  className,
}: GranolaConnectionCardProps) {
  const locale = useGranolaLocale();
  const copy = granolaCopy(locale).mine;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [replacing, setReplacing] = useState(false);

  const reload = useCallback(async () => {
    try {
      const { deployed, connection } = await api.mine();
      setLoad(deployed ? { kind: 'ready', connection } : { kind: 'not_deployed' });
    } catch {
      setLoad({ kind: 'failed' });
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const changed = (connection: GranolaConnection | null) => {
    setLoad({ kind: 'ready', connection });
    setReplacing(false);
    onChange?.(connection);
  };

  const connection = load.kind === 'ready' ? load.connection : null;
  const broken = connection?.status === 'broken';

  return (
    <section
      className={cn('flex flex-col gap-3 rounded-xl border border-border/60 p-4', className)}
      aria-labelledby="granola-mine-title"
      data-testid="granola-connection-card"
      data-status={connection ? (broken ? 'broken' : 'ok') : load.kind}
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 id="granola-mine-title" className="text-sm font-medium text-foreground">
            {copy.title}
          </h3>
          {connection ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className={cn(
                  'inline-block size-2 shrink-0 rounded-full',
                  broken ? 'bg-warning' : 'bg-primary',
                )}
                aria-hidden="true"
              />
              {broken ? copy.status.broken : copy.status.ok}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">{copy.description}</p>
      </header>

      {load.kind === 'not_deployed' ? (
        <p className="text-xs text-muted-foreground">{copy.notDeployed}</p>
      ) : load.kind === 'failed' ? (
        <p className="text-xs text-destructive">{copy.loadFailed}</p>
      ) : load.kind === 'ready' && !connection ? (
        <KeyForm api={api} copy={copy} onConnected={changed} />
      ) : connection ? (
        <>
          <p className="text-xs text-muted-foreground" data-testid="granola-connection-summary">
            {copy.connected(connection.keyLast4)} ·{' '}
            {connection.syncedThrough
              ? copy.syncedAt(day(connection.syncedThrough, locale))
              : copy.neverSynced}
            {connection.folderId ? ` · ${copy.folderOnly}` : ''}
          </p>
          {broken ? (
            <p className="flex items-start gap-1.5 text-xs text-foreground" role="alert">
              <TriangleAlert className="mt-px size-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span>{copy.broken[connection.lastError ?? 'key_invalid']}</span>
            </p>
          ) : null}
          {broken || replacing ? (
            <KeyForm
              api={api}
              copy={copy}
              onConnected={changed}
              folderId={connection.folderId ?? null}
              onCancel={broken ? undefined : () => setReplacing(false)}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setReplacing(true)}>
                {copy.replaceKey}
              </Button>
            </div>
          )}
          <Disconnect api={api} copy={copy} onDisconnected={() => changed(null)} />
        </>
      ) : null}
    </section>
  );
}

function KeyForm({
  api,
  copy,
  onConnected,
  folderId = null,
  onCancel,
}: {
  api: MyGranolaApi;
  copy: GranolaMineCopy;
  onConnected: (connection: GranolaConnection) => void;
  folderId?: string | null;
  onCancel?: () => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [folder, setFolder] = useState(folderId ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { connection } = await api.connect({
        apiKey: apiKey.trim(),
        folderId: folder.trim() || null,
        consentVersion: GRANOLA_USER_CONSENT_VERSION,
      });
      setApiKey('');
      onConnected(connection);
    } catch (err) {
      setError(connectErrorOf(err, copy));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      data-testid="granola-key-form"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="granola-mine-key">{copy.apiKey}</Label>
        <Input
          id="granola-mine-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={KEY_PLACEHOLDER}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <span className="text-xs text-muted-foreground">{copy.apiKeyHint}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="granola-mine-folder">{copy.folder}</Label>
        <Input
          id="granola-mine-folder"
          value={folder}
          maxLength={100}
          onChange={(e) => setFolder(e.target.value)}
        />
        <span className="text-xs text-muted-foreground">{copy.folderHint}</span>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="granola-mine-consent"
          checked={consent}
          onCheckedChange={(checked) => setConsent(checked === true)}
        />
        <Label htmlFor="granola-mine-consent" className="text-xs leading-snug font-normal">
          {copy.consent}
        </Label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          size="sm"
          className="w-full sm:w-auto"
          disabled={busy || !consent || apiKey.trim().length < 8}
        >
          {busy ? copy.connecting : copy.connect}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
            {copy.cancel}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert" data-testid="granola-key-error">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function Disconnect({
  api,
  copy,
  onDisconnected,
}: {
  api: MyGranolaApi;
  copy: GranolaMineCopy;
  onDisconnected: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const disconnect = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api.disconnect();
      onDisconnected();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (!confirming)
    return (
      <div>
        <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
          {copy.disconnect}
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">{copy.disconnectHint}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="destructive" onClick={() => void disconnect()} disabled={busy}>
          {busy ? copy.disconnecting : copy.confirmDisconnect}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
          {copy.cancel}
        </Button>
      </div>
      {failed ? <p className="text-xs text-destructive">{copy.errors.generic}</p> : null}
    </div>
  );
}
