'use client';

// The Granola call picker, in two scopes. "Mine" (every person): their own Granola connection
// (the card) and their own calls, sent only to brands they administer. "Team" (Continuum staff
// only; the Backend refuses anyone else): calls the team
// recorded in Granola arrive as metadata — title, date, who was there — and staff decide, one call
// at a time, which brand each feeds: assign it (the brand matching its attendees' company is
// suggested, never applied), hold it for a brand that does not exist yet, or ignore it. Held calls
// that look like the brand open behind the sheet are surfaced first (a brand just created at
// onboarding). Assigning imports the transcript into that brand and files what it says about the
// brand's context in its Inbox, for the owner to approve.

import {
  GRANOLA_CONSENT_VERSION,
  type GranolaBrand,
  type GranolaCall,
  type GranolaCallStatus,
  type GranolaConnection,
} from '@continuum/contracts';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, SquareArrowOutUpRight } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import {
  type GranolaApi,
  granolaApi,
  type MyGranolaApi,
  myGranolaApi,
  myGranolaPickerApi,
} from './api';
import { type GranolaCopy, granolaCopy, useGranolaLocale } from './copy';
import { GranolaConnectionCard } from './GranolaConnectionCard';

export type GranolaScope = 'team' | 'mine';

export type GranolaPanelProps = {
  /** The brand open behind the sheet: held calls that look like it are shown first. */
  brandId: string;
  /** Continuum staff also see the team's picker; everyone else sees only their own calls. */
  staff?: boolean;
  /** Tests pass their own; the page uses the Backend. */
  api?: GranolaApi;
  /** The person's own connection and picker (tests pass their own). */
  mine?: { connection: MyGranolaApi; picker: GranolaApi };
  className?: string;
};

type StatusFilter = GranolaCallStatus | 'all';
type Load =
  | { kind: 'loading' }
  | { kind: 'not_deployed' }
  | { kind: 'staff_only' }
  | { kind: 'failed' }
  | { kind: 'ready'; connections: GranolaConnection[] };

const refusedAsStaffOnly = (err: unknown) =>
  err instanceof ApiError && err.status === 403 && err.payload?.error === 'staff_only';
const refusedAsNotDeployed = (err: unknown) =>
  err instanceof ApiError && err.status === 503 && err.payload?.error === 'granola_not_deployed';

function day(iso: string, locale: 'es' | 'en'): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleString(locale === 'es' ? 'es-MX' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function GranolaPanel({
  brandId,
  staff = false,
  api = granolaApi,
  mine = { connection: myGranolaApi, picker: myGranolaPickerApi },
  className,
}: GranolaPanelProps) {
  const locale = useGranolaLocale();
  const copy = granolaCopy(locale);
  const [scope, setScope] = useState<GranolaScope>(staff ? 'team' : 'mine');
  const current: GranolaScope = staff ? scope : 'mine';

  return (
    <section
      className={cn('flex flex-col gap-3', className)}
      aria-labelledby="granola-title"
      data-testid="granola-panel"
      data-scope={current}
    >
      <header className="flex flex-col gap-1">
        <h2 id="granola-title" className="text-lg font-semibold">
          {copy.title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {current === 'team' ? copy.description : copy.mineDescription}
        </p>
      </header>
      {staff ? (
        <fieldset className="flex flex-wrap gap-1 border-0 p-0" aria-label={copy.title}>
          {(['team', 'mine'] as const).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={current === s ? 'secondary' : 'ghost'}
              aria-pressed={current === s}
              onClick={() => setScope(s)}
            >
              {copy.scope[s]}
            </Button>
          ))}
        </fieldset>
      ) : null}
      {current === 'team' ? (
        <TeamPicker api={api} brandId={brandId} />
      ) : (
        <MinePicker api={mine.picker} connectionApi={mine.connection} brandId={brandId} />
      )}
    </section>
  );
}

/** A person's own calls: their connection card, then (once connected) their picker. */
function MinePicker({
  api,
  connectionApi,
  brandId,
}: {
  api: GranolaApi;
  connectionApi: MyGranolaApi;
  brandId: string;
}) {
  const locale = useGranolaLocale();
  const copy = granolaCopy(locale);
  const [connections, setConnections] = useState<GranolaConnection[] | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    connectionApi
      .mine()
      .then(({ connection }) => {
        if (!cancelled) setConnections(connection ? [connection] : []);
      })
      .catch(() => {
        if (!cancelled) setConnections([]);
      });
    return () => {
      cancelled = true;
    };
  }, [connectionApi, version]);

  return (
    <div className="flex flex-col gap-3">
      <GranolaConnectionCard api={connectionApi} onChange={() => setVersion((v) => v + 1)} />
      {connections && connections.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.mine.connectFirst}</p>
      ) : connections ? (
        <Picker
          key={version}
          api={api}
          copy={copy}
          locale={locale}
          brandId={brandId}
          connections={connections}
          scope="mine"
        />
      ) : null}
    </div>
  );
}

function TeamPicker({ api, brandId }: { api: GranolaApi; brandId: string }) {
  const locale = useGranolaLocale();
  const copy = granolaCopy(locale);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  const reload = useCallback(async () => {
    try {
      const { deployed, connections } = await api.connections();
      setLoad(deployed ? { kind: 'ready', connections } : { kind: 'not_deployed' });
    } catch (err) {
      setLoad(
        refusedAsStaffOnly(err)
          ? { kind: 'staff_only' }
          : refusedAsNotDeployed(err)
            ? { kind: 'not_deployed' }
            : { kind: 'failed' },
      );
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <>
      {load.kind === 'not_deployed' ? (
        <p className="text-sm text-muted-foreground">{copy.notDeployed}</p>
      ) : load.kind === 'staff_only' ? (
        <p className="text-sm text-muted-foreground">{copy.staffOnly}</p>
      ) : load.kind === 'failed' ? (
        <p className="text-sm text-destructive">{copy.loadFailed}</p>
      ) : load.kind === 'ready' && load.connections.length === 0 ? (
        <ConnectForm api={api} copy={copy} onConnected={() => void reload()} />
      ) : load.kind === 'ready' ? (
        <Picker
          api={api}
          copy={copy}
          locale={locale}
          brandId={brandId}
          connections={load.connections}
          scope="team"
        />
      ) : null}
    </>
  );
}

function ConnectForm({
  api,
  copy,
  onConnected,
}: {
  api: GranolaApi;
  copy: GranolaCopy;
  onConnected: () => void;
}) {
  const [label, setLabel] = useState('Continuum');
  const [apiKey, setApiKey] = useState('');
  const [domains, setDomains] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api.connect({
        label: label.trim() || 'Continuum',
        apiKey: apiKey.trim(),
        ownDomains: domains
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
        consentVersion: GRANOLA_CONSENT_VERSION,
      });
      setApiKey('');
      onConnected();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      data-testid="granola-connect"
    >
      <h3 className="text-sm font-semibold">{copy.connectTitle}</h3>
      <p className="text-xs text-muted-foreground">{copy.connectHint}</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="granola-label">{copy.label}</Label>
        <Input
          id="granola-label"
          value={label}
          maxLength={120}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="granola-key">{copy.apiKey}</Label>
        <Input
          id="granola-key"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <span className="text-xs text-muted-foreground">{copy.apiKeyHint}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="granola-domains">{copy.ownDomains}</Label>
        <Input id="granola-domains" value={domains} onChange={(e) => setDomains(e.target.value)} />
        <span className="text-xs text-muted-foreground">{copy.ownDomainsHint}</span>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="granola-consent"
          checked={consent}
          onCheckedChange={(checked) => setConsent(checked === true)}
        />
        <Label htmlFor="granola-consent" className="text-xs leading-snug font-normal">
          {copy.consent}
        </Label>
      </div>
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy || !consent || apiKey.trim().length < 8}>
          {busy ? copy.connecting : copy.connect}
        </Button>
        {failed ? <span className="text-xs text-destructive">{copy.connectFailed}</span> : null}
      </div>
    </form>
  );
}

function Picker({
  api,
  copy,
  locale,
  brandId,
  connections,
  scope,
}: {
  api: GranolaApi;
  copy: GranolaCopy;
  locale: 'es' | 'en';
  brandId: string;
  connections: GranolaConnection[];
  scope: GranolaScope;
}) {
  const [status, setStatus] = useState<StatusFilter>('held');
  const [q, setQ] = useState('');
  const [domain, setDomain] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [calls, setCalls] = useState<GranolaCall[] | null>(null);
  const [matches, setMatches] = useState<GranolaCall[]>([]);
  const [failed, setFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  // What the last decision did, kept here: the decided call leaves the list it was in.
  const [notice, setNotice] = useState<string | null>(null);
  const changed = (note: string | null) => {
    setNotice(note);
    void refresh();
  };

  const refresh = useCallback(async () => {
    try {
      const [listed, matched] = await Promise.all([
        api.calls({
          ...(status === 'all' ? {} : { status }),
          ...(q.trim() ? { q: q.trim() } : {}),
          ...(domain.trim() ? { domain: domain.trim() } : {}),
          ...(from ? { from: new Date(from).toISOString() } : {}),
          ...(to ? { to: new Date(`${to}T23:59:59`).toISOString() } : {}),
        }),
        api.matches(brandId),
      ]);
      setCalls(listed.calls);
      setMatches(matched.calls);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, brandId, status, q, domain, from, to]);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 250);
    return () => clearTimeout(timer);
  }, [refresh]);

  const syncAll = async () => {
    setSyncing(true);
    setSyncNote(null);
    try {
      let total = 0;
      for (const connection of connections) {
        if (connection.status === 'broken') continue;
        total += (await api.sync(connection.id)).synced;
      }
      setSyncNote(copy.synced(total));
      await refresh();
    } catch {
      setSyncNote(copy.actionFailed);
    } finally {
      setSyncing(false);
    }
  };

  const statuses: StatusFilter[] = ['held', 'assigned', 'ignored', 'all'];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {(scope === 'team' ? connections : []).map((c) => (
          <span key={c.id}>
            {copy.connection(c.label, c.keyLast4)} ·{' '}
            {c.syncedThrough ? copy.syncedAt(day(c.syncedThrough, locale)) : copy.neverSynced}
          </span>
        ))}
        <Button size="sm" variant="outline" onClick={() => void syncAll()} disabled={syncing}>
          <RefreshCw aria-hidden="true" />
          {syncing ? copy.syncing : copy.syncNow}
        </Button>
        {syncNote ? <span>{syncNote}</span> : null}
      </div>

      {matches.length > 0 ? (
        <section
          className="flex flex-col gap-2 rounded-lg border border-primary/40 p-3"
          data-testid="granola-matches"
        >
          <h3 className="text-sm font-semibold">{copy.matchesTitle(matches.length)}</h3>
          {matches.map((call) => (
            <CallRow
              key={call.id}
              call={call}
              api={api}
              copy={copy}
              locale={locale}
              canHold={scope === 'team'}
              onChanged={changed}
            />
          ))}
        </section>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor="granola-q">{copy.search}</Label>
          <Input
            id="granola-q"
            value={q}
            placeholder={copy.searchPlaceholder}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="granola-domain">{copy.domain}</Label>
          <Input id="granola-domain" value={domain} onChange={(e) => setDomain(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="granola-from">{copy.from}</Label>
            <Input
              id="granola-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="granola-to">{copy.to}</Label>
            <Input id="granola-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
      </div>
      <fieldset className="flex flex-wrap gap-1 border-0 p-0" aria-label={copy.search}>
        {statuses.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={status === s ? 'secondary' : 'ghost'}
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
          >
            {copy.status[s]}
          </Button>
        ))}
      </fieldset>

      {notice ? (
        <p className="text-sm text-muted-foreground" role="status" data-testid="granola-notice">
          {notice}
        </p>
      ) : null}
      {failed ? <p className="text-sm text-destructive">{copy.loadFailed}</p> : null}
      {calls && calls.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.empty}</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {(calls ?? []).map((call) => (
          <li key={call.id}>
            <CallRow
              call={call}
              api={api}
              copy={copy}
              locale={locale}
              canHold={scope === 'team'}
              onChanged={changed}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function CallRow({
  call,
  api,
  copy,
  locale,
  canHold,
  onChanged,
}: {
  call: GranolaCall;
  api: GranolaApi;
  copy: GranolaCopy;
  locale: 'es' | 'en';
  /** Hold for a new brand is the team's (a prospect without a brand); a person's own call is not. */
  canHold: boolean;
  onChanged: (note: string | null) => void;
}) {
  const [mode, setMode] = useState<'idle' | 'pick' | 'hold'>('idle');
  const [pending, setPending] = useState<{ id: string; name: string } | null>(null);
  const [brandQ, setBrandQ] = useState('');
  const [brands, setBrands] = useState<GranolaBrand[]>([]);
  const [prospect, setProspect] = useState(call.prospect ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (mode !== 'pick') return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .brands(brandQ)
        .then(({ brands: found }) => {
          if (!cancelled) setBrands(found);
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, mode, brandQ]);

  const act = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setFailed(false);
    try {
      const note = await work();
      setMode('idle');
      setPending(null);
      onChanged(note);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const assign = (target: { id: string; name: string }) =>
    act(async () => {
      const done = await api.assign(call.id, target.id, locale);
      return `${call.title} · ${copy.assigned(target.name)}. ${copy.assignedResult(done.proposals, done.canvasId !== null)}`;
    });

  const suggestion = call.suggestion;
  const held = call.status === 'held';

  return (
    <article className="flex flex-col gap-2 rounded-lg border p-3" data-testid="granola-call">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{call.title}</p>
        <span className="text-xs text-muted-foreground tabular-nums">
          {day(call.meetingAt, locale)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span>{copy.attendees(call.attendees.length)}</span>
        {call.domains.map((d) => (
          <Badge key={d} variant="outline">
            {d}
          </Badge>
        ))}
        {call.webUrl ? (
          <a
            href={call.webUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
          >
            <SquareArrowOutUpRight className="size-3" aria-hidden="true" />
            {copy.openInGranola}
          </a>
        ) : null}
      </div>

      {call.status === 'assigned' ? (
        <Badge variant="secondary" className="self-start">
          {copy.assigned(call.brandName ?? '—')}
        </Badge>
      ) : call.status === 'ignored' ? (
        <Badge variant="outline" className="self-start">
          {copy.ignored}
        </Badge>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="granola-suggestion">
          {call.prospect ? `${copy.heldFor(call.prospect)} · ` : ''}
          {suggestion.kind === 'suggested'
            ? copy.suggested(suggestion.brandName ?? '—')
            : suggestion.kind === 'ambiguous'
              ? copy.ambiguous
              : copy.noSuggestion}
        </p>
      )}

      {held && pending ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void assign(pending)} disabled={busy}>
            {busy ? copy.assigning : copy.confirmAssign(pending.name)}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPending(null)} disabled={busy}>
            {copy.cancel}
          </Button>
        </div>
      ) : held ? (
        <div className="flex flex-wrap gap-2">
          {suggestion.kind === 'suggested' ? (
            <Button
              size="sm"
              onClick={() =>
                setPending({
                  id: suggestion.brandId,
                  name: suggestion.brandName ?? suggestion.brandId,
                })
              }
            >
              {copy.assignTo(suggestion.brandName ?? '—')}
            </Button>
          ) : null}
          {suggestion.kind === 'ambiguous'
            ? suggestion.brands.map((b) => (
                <Button
                  key={b.brandId}
                  size="sm"
                  variant="outline"
                  onClick={() => setPending({ id: b.brandId, name: b.brandName ?? b.brandId })}
                >
                  {copy.assignTo(b.brandName ?? '—')}
                </Button>
              ))
            : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMode(mode === 'pick' ? 'idle' : 'pick')}
          >
            {copy.pickBrand}
          </Button>
          {canHold ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setMode(mode === 'hold' ? 'idle' : 'hold')}
            >
              {copy.hold}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await api.ignore(call.id);
                return `${call.title}: ${copy.ignored}`;
              })
            }
          >
            {copy.ignore}
          </Button>
        </div>
      ) : null}

      {held && mode === 'pick' && !pending ? (
        <div className="flex flex-col gap-1.5">
          <Input
            aria-label={copy.pickBrand}
            value={brandQ}
            placeholder={copy.brandSearchPlaceholder}
            onChange={(e) => setBrandQ(e.target.value)}
          />
          <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
            {brands.map((b) => (
              <li key={b.id}>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => setPending({ id: b.id, name: b.name })}
                >
                  {b.name}
                  {b.domains[0] ? (
                    <span className="text-xs text-muted-foreground">{b.domains[0]}</span>
                  ) : null}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {held && mode === 'hold' && !pending ? (
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label={copy.prospectPlaceholder}
            className="min-w-0 flex-1"
            value={prospect}
            maxLength={200}
            placeholder={copy.prospectPlaceholder}
            onChange={(e) => setProspect(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await api.hold(call.id, prospect.trim() || null);
                return copy.heldFor(prospect.trim() || call.title);
              })
            }
          >
            {copy.saveHold}
          </Button>
        </div>
      ) : null}

      {failed ? <p className="text-xs text-destructive">{copy.actionFailed}</p> : null}
    </article>
  );
}
