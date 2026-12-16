'use client';

// The editable summary every watch starts from (plan 079): one sentence a person can read aloud,
// each bold phrase a single choice. "Try on recent data" replays the last 30 days with no side
// effects; "Review and turn on" shows the next three checks, what it reads, what it may spend and
// the largest thing it can do without another click before anything goes live. Saving always
// lands in draft; turning on is its own step against the saved revision.

import {
  type AutomationCatalog,
  type AutomationDraft,
  type AutomationResult,
  type AutomationScan,
  type AutomationWatch,
  automationDraftSchema,
} from '@continuum/contracts/watchman';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { automationQueryKeys, runAutomation } from '@/lib/watchman/automation';
import {
  cadenceToCron,
  cronToCadence,
  isRefusal,
  WATCH_DAYS,
  type WatchDays,
  type WatchDetector,
  watchReach,
  withDetector,
  withRender,
} from '@/lib/watchman/watchDraft';
import { useWatchErrorText } from './useWatchErrorText';
import { fieldIssue, useWatchLabels, type WatchLabels } from './watchLabels';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const VARIATIONS = ['1', '2', '3'] as const;

function timeZones(current: string): string[] {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = [];
  }
  return zones.includes(current) ? zones : [current, ...zones];
}

/** One bold phrase in the sentence: a select that reads as the words it stands for. */
function Phrase<V extends string>({
  label,
  value,
  items,
  onChange,
  disabled,
}: {
  label: string;
  value: V;
  items: Readonly<Record<V, string>>;
  onChange: (value: V) => void;
  disabled?: boolean;
}) {
  return (
    <Select<V> value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        aria-label={label}
        className="inline-flex h-auto w-auto max-w-full gap-1 rounded-none border-0 border-b border-dashed border-foreground/40 bg-transparent px-0.5 py-0 font-semibold shadow-none hover:border-primary focus-visible:ring-2"
      >
        <SelectValue items={items} />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(items) as V[]).map((key) => (
          <SelectItem key={key} value={key}>
            {items[key]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function NumberPhrase({
  label,
  value,
  onChange,
  min = 0,
  step = 1,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number) => void;
  min?: number;
  step?: number;
}) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={min}
      step={step}
      value={value ?? ''}
      onChange={(event) => onChange(Number(event.target.value))}
      className="inline-flex h-7 w-24 px-2 font-semibold"
    />
  );
}

export function WatchEditor({
  brandId,
  initial,
  watch,
  catalog,
  entityName,
  onSaved,
  onCancel,
}: {
  brandId: string;
  initial: AutomationDraft;
  watch: AutomationWatch | null;
  catalog: AutomationCatalog | undefined;
  /** The name an entry point knew (an ad's), for a selection the catalog has not listed. */
  entityName?: string;
  onSaved: (watch: AutomationWatch) => void;
  onCancel: () => void;
}) {
  const labels = useWatchLabels();
  const { uiText } = labels;
  const errorText = useWatchErrorText();
  const queryClient = useQueryClient();
  const nameId = useId();
  const instructionId = useId();
  const [draft, setDraft] = useState<AutomationDraft>(initial);
  const [saved, setSaved] = useState<AutomationWatch | null>(watch);
  const [dirty, setDirty] = useState(watch === null);
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [preview, setPreview] = useState<AutomationResult | null>(null);
  const [review, setReview] = useState<AutomationResult | null>(null);
  const [refusal, setRefusal] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  const update = (next: AutomationDraft) => {
    setDraft(next);
    setDirty(true);
    setPreview(null);
    setReview(null);
    setRefusal([]);
  };
  const parsed = automationDraftSchema.safeParse(draft);
  const problems = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => fieldIssue(labels, String(issue.path[0]))))];

  const scopes = useMemo(() => {
    const listed = catalog?.scopes ?? [];
    const known = listed.some(
      (s) => s.accountId === draft.accountId && s.entityId === draft.entityId,
    );
    return known
      ? listed
      : [
          {
            accountId: draft.accountId,
            scope: draft.scope,
            entityId: draft.entityId,
            name: entityName ?? draft.entityId,
          },
          ...listed,
        ];
  }, [catalog, draft.accountId, draft.entityId, draft.scope, entityName]);
  const scopeKey = (s: { accountId: string; entityId: string }) => `${s.accountId}|${s.entityId}`;
  const scopeItems = Object.fromEntries(
    scopes.map((s) => [scopeKey(s), `${s.name} · ${labels.scope[s.scope]}`]),
  );
  const selectedScope = scopes.find((s) => scopeKey(s) === scopeKey(draft)) ?? scopes[0];
  const unlisted =
    Boolean(catalog) && !catalog?.scopes.some((s) => scopeKey(s) === scopeKey(draft));
  const templateItems = Object.fromEntries(
    (catalog?.templates ?? []).map((template) => [template.key, template.name]),
  );
  const cadence = cronToCadence(draft.cron);
  const dayItems = Object.fromEntries(WATCH_DAYS.map((d) => [d, labels.days[d]])) as Record<
    WatchDays,
    string
  >;
  const hourItems = Object.fromEntries(HOURS.map((h) => [String(h), labels.hour(h)]));
  const zoneItems = Object.fromEntries(timeZones(draft.timezone).map((z) => [z, z]));

  const simulate = useMutation({
    mutationFn: () => runAutomation(brandId, { op: 'simulate', draft }),
    onSuccess: setPreview,
    onError: (error) => setFailure(errorText(error)),
  });
  const validate = useMutation({
    mutationFn: () => runAutomation(brandId, { op: 'validate', draft }),
    onSuccess: (result) => {
      setReview(result);
      setStep('review');
    },
    onError: (error) => setFailure(errorText(error)),
  });
  const persist = async (): Promise<AutomationWatch> => {
    if (saved && !dirty) return saved;
    const result = await runAutomation(
      brandId,
      saved
        ? { op: 'save', watchId: saved.id, revision: saved.revision, draft }
        : { op: 'save', draft },
    );
    const next = result.watches?.[0];
    if (!next) throw new Error(result.issues?.join(' ') || 'save_failed');
    setSaved(next);
    setDirty(false);
    await queryClient.invalidateQueries({ queryKey: automationQueryKeys.all(brandId) });
    return next;
  };
  const save = useMutation({
    mutationFn: persist,
    onSuccess: onSaved,
    onError: (error) => setFailure(errorText(error)),
  });
  const activate = useMutation({
    mutationFn: async () => {
      const current = await persist();
      const result = await runAutomation(brandId, {
        op: 'activate',
        watchId: current.id,
        revision: current.revision,
      });
      return { current, result };
    },
    onSuccess: async ({ current, result }) => {
      await queryClient.invalidateQueries({ queryKey: automationQueryKeys.all(brandId) });
      if (isRefusal(result)) {
        setRefusal(result.issues ?? []);
        return;
      }
      onSaved(result.watches?.[0] ?? current);
    },
    onError: (error) => setFailure(errorText(error)),
  });
  const busy = simulate.isPending || validate.isPending || save.isPending || activate.isPending;
  const act = (run: () => void) => {
    setFailure(null);
    run();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <Label htmlFor={nameId} className="text-xs text-muted-foreground">
            {uiText('watch_name_label')}
          </Label>
          <Input
            id={nameId}
            value={draft.name}
            maxLength={200}
            onChange={(event) => update({ ...draft, name: event.target.value })}
            className="text-lg font-semibold"
          />
        </CardHeader>
        <CardContent className="space-y-3 text-base leading-8">
          <p>
            <Phrase<WatchDetector>
              label={uiText('watch_choice_detector')}
              value={draft.detector}
              items={labels.detector}
              onChange={(detector) => update(withDetector(draft, detector))}
            />
          </p>
          <p>
            {uiText('watch_sentence_check')}{' '}
            <Phrase
              label={uiText('watch_choice_scope')}
              value={selectedScope ? scopeKey(selectedScope) : ''}
              items={scopeItems}
              onChange={(key) => {
                const next = scopes.find((s) => scopeKey(s) === key);
                if (next)
                  update({
                    ...draft,
                    accountId: next.accountId,
                    scope: next.scope,
                    entityId: next.entityId,
                  });
              }}
            />{' '}
            {cadence ? (
              <>
                <Phrase<WatchDays>
                  label={uiText('watch_choice_days')}
                  value={cadence.days}
                  items={dayItems}
                  onChange={(days) =>
                    update({ ...draft, cron: cadenceToCron({ ...cadence, days }) })
                  }
                />{' '}
                {uiText('watch_sentence_at')}{' '}
                <Phrase
                  label={uiText('watch_choice_hour')}
                  value={String(cadence.hour)}
                  items={hourItems}
                  onChange={(hour) =>
                    update({ ...draft, cron: cadenceToCron({ ...cadence, hour: Number(hour) }) })
                  }
                />
              </>
            ) : (
              <span className="font-semibold">{uiText('watch_custom_schedule')}</span>
            )}{' '}
            <Phrase
              label={uiText('watch_choice_timezone')}
              value={draft.timezone}
              items={zoneItems}
              onChange={(timezone) => update({ ...draft, timezone })}
            />
          </p>
          {unlisted ? (
            <p className="text-sm text-amber-700 dark:text-amber-400" role="status">
              {uiText('watch_scope_unlisted')}
            </p>
          ) : null}
          <p>
            {draft.detector === 'cpl' ? (
              <>
                {uiText('watch_sentence_cpl')}{' '}
                <NumberPhrase
                  label={uiText('watch_choice_threshold')}
                  value={draft.threshold}
                  min={0.01}
                  step={0.01}
                  onChange={(threshold) => update({ ...draft, threshold })}
                />
                {', '}
              </>
            ) : (
              <>{uiText('watch_sentence_fatigue')} </>
            )}
            <Phrase<'alert' | 'explain'>
              label={uiText('watch_choice_explain')}
              value={draft.explain ? 'explain' : 'alert'}
              items={{
                alert: uiText('watch_explain_off'),
                explain: uiText('watch_explain_on'),
              }}
              onChange={(value) => update({ ...draft, explain: value === 'explain' })}
            />
          </p>
          {draft.detector === 'fatigue' ? (
            <div className="space-y-3">
              <p>
                {uiText('watch_sentence_render')}{' '}
                <Phrase<AutomationDraft['render']>
                  label={uiText('watch_choice_render')}
                  value={draft.render}
                  items={labels.render}
                  onChange={(render) => update(withRender(draft, render))}
                />
              </p>
              {draft.render !== 'off' ? (
                <>
                  <p>
                    {uiText('watch_sentence_prepare')}{' '}
                    <Phrase<(typeof VARIATIONS)[number]>
                      label={uiText('watch_choice_variations')}
                      value={String(draft.variations) as (typeof VARIATIONS)[number]}
                      items={{ '1': '1', '2': '2', '3': '3' }}
                      onChange={(value) => update({ ...draft, variations: Number(value) })}
                    />{' '}
                    {uiText('watch_sentence_using')}{' '}
                    {Object.keys(templateItems).length ? (
                      <Phrase
                        label={uiText('watch_choice_template')}
                        value={draft.templateKey ?? ''}
                        items={templateItems}
                        onChange={(templateKey) => update({ ...draft, templateKey })}
                      />
                    ) : (
                      <span className="font-semibold">{uiText('watch_no_templates')}</span>
                    )}
                  </p>
                  <p>
                    {uiText('watch_sentence_spend')}{' '}
                    <NumberPhrase
                      label={uiText('watch_choice_credits_check')}
                      value={draft.creditsPerCheck}
                      onChange={(creditsPerCheck) => update({ ...draft, creditsPerCheck })}
                    />{' '}
                    {uiText('watch_sentence_per_check')}{' '}
                    <NumberPhrase
                      label={uiText('watch_choice_credits_month')}
                      value={draft.creditsPerMonth}
                      onChange={(creditsPerMonth) => update({ ...draft, creditsPerMonth })}
                    />{' '}
                    {uiText('watch_sentence_per_month')}
                  </p>
                  <div className="space-y-1">
                    <Label htmlFor={instructionId} className="text-sm text-muted-foreground">
                      {uiText('watch_instruction_label')}
                    </Label>
                    <Textarea
                      id={instructionId}
                      maxLength={1000}
                      value={draft.instruction ?? ''}
                      onChange={(event) => {
                        const instruction = event.target.value;
                        const { instruction: _old, ...rest } = draft;
                        update(instruction.trim() ? { ...rest, instruction } : rest);
                      }}
                    />
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Lock className="mt-1.5 size-3.5 shrink-0" aria-hidden />
            {uiText('watch_locked_line')}
          </p>
          {problems.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-destructive" aria-live="polite">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>

      {failure ? (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      ) : null}

      {step === 'edit' ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy || !parsed.success}
            onClick={() => act(() => simulate.mutate())}
          >
            {simulate.isPending ? uiText('watch_trying') : uiText('watch_try_recent')}
          </Button>
          <Button
            variant="outline"
            disabled={busy || !parsed.success || (!dirty && saved !== null)}
            onClick={() => act(() => save.mutate())}
          >
            {uiText('watch_save_draft')}
          </Button>
          {saved?.state !== 'active' || dirty ? (
            <Button disabled={busy || !parsed.success} onClick={() => act(() => validate.mutate())}>
              {uiText('watch_review_turn_on')}
            </Button>
          ) : null}
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {uiText('watch_cancel')}
          </Button>
          {saved && saved.state === 'active' && dirty ? (
            <p className="w-full text-xs text-muted-foreground">{uiText('watch_edit_pauses')}</p>
          ) : null}
        </div>
      ) : null}

      {preview ? <PreviewCard labels={labels} result={preview} draft={draft} /> : null}

      {step === 'review' && review ? (
        <TurnOnCard
          labels={labels}
          draft={draft}
          result={review}
          refusal={refusal}
          scopeName={selectedScope?.name ?? draft.entityId}
          busy={busy}
          onBack={() => setStep('edit')}
          onTurnOn={() => act(() => activate.mutate())}
        />
      ) : null}
    </div>
  );
}

function PreviewCard({
  labels,
  result,
  draft,
}: {
  labels: WatchLabels;
  result: AutomationResult;
  draft: AutomationDraft;
}) {
  const { uiText } = labels;
  const scan: AutomationScan | undefined = result.preview;
  const first = scan?.findings[0];
  const total = scan ? scan.checked + scan.skipped : 0;
  const eligible = scan?.findings.filter((finding) => finding.kind === 'creative') ?? [];
  const ceiling = draft.creditsPerCheck * eligible.length;
  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle>{uiText('watch_preview_title')}</CardTitle>
        <CardDescription>{uiText('watch_preview_note')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {scan ? (
          <>
            <p>
              {uiText('watch_preview_coverage', {
                checked: scan.checked,
                total,
                findings: scan.findings.length,
              })}
            </p>
            {first ? <FindingDetail labels={labels} finding={first} /> : null}
            {draft.render !== 'off' ? (
              <p className="text-muted-foreground">
                {uiText('watch_preview_cost', { credits: ceiling })}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-muted-foreground">{uiText('watch_preview_none')}</p>
        )}
        <IssueList labels={labels} issues={[...(scan?.issues ?? []), ...(result.issues ?? [])]} />
      </CardContent>
    </Card>
  );
}

export function FindingDetail({
  labels,
  finding,
}: {
  labels: WatchLabels;
  finding: AutomationScan['findings'][number];
}) {
  const evidence = Object.entries(finding.evidence);
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {labels.kind[finding.kind]} · {labels.when(finding.observedAt)}
      </p>
      <p className="mt-1">{finding.summary}</p>
      {evidence.length ? (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            {labels.uiText('watch_evidence')}
          </summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {evidence.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-mono text-muted-foreground">{key}</dt>
                <dd>
                  <code>{value === null ? '—' : String(value)}</code>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </div>
  );
}

export function IssueList({ labels, issues }: { labels: WatchLabels; issues: string[] }) {
  if (!issues.length) return null;
  return (
    <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
      <p className="text-sm font-medium">{labels.uiText('watch_issues_title')}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
        {issues.map((issue) => (
          <li key={issue}>{issue}</li>
        ))}
      </ul>
    </div>
  );
}

function TurnOnCard({
  labels,
  draft,
  result,
  refusal,
  scopeName,
  busy,
  onBack,
  onTurnOn,
}: {
  labels: WatchLabels;
  draft: AutomationDraft;
  result: AutomationResult;
  refusal: string[];
  scopeName: string;
  busy: boolean;
  onBack: () => void;
  onTurnOn: () => void;
}) {
  const { uiText } = labels;
  const issues = [...(result.issues ?? []), ...refusal];
  const runs = result.nextRuns ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{uiText('watch_review_title')}</CardTitle>
        <CardDescription>{uiText('watch_review_note')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <section aria-label={uiText('watch_review_next')}>
          <h3 className="font-medium">{uiText('watch_review_next')}</h3>
          {runs.length ? (
            <ul className="mt-1 space-y-0.5">
              {runs.slice(0, 3).map((run) => (
                <li key={run}>
                  {new Date(run).toLocaleString(labels.locale, {
                    weekday: 'long',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: draft.timezone,
                  })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{uiText('watch_review_no_runs')}</p>
          )}
        </section>
        <section>
          <h3 className="font-medium">{uiText('watch_review_reads')}</h3>
          <p>{uiText('watch_review_reads_detail', { scope: scopeName })}</p>
        </section>
        <section>
          <h3 className="font-medium">{uiText('watch_review_spend')}</h3>
          <p>
            {draft.render === 'off'
              ? uiText('watch_review_spend_none')
              : uiText('watch_review_spend_limits', {
                  check: draft.creditsPerCheck,
                  month: draft.creditsPerMonth,
                })}
          </p>
        </section>
        <section>
          <h3 className="font-medium">{uiText('watch_review_without_click')}</h3>
          <p data-testid="watch-reach">{labels.reach[watchReach(draft)]}</p>
          <p className="text-muted-foreground">{uiText('watch_locked_line')}</p>
        </section>
        <section>
          <h3 className="font-medium">{uiText('watch_review_recipients')}</h3>
          <p>{uiText('watch_review_recipients_detail')}</p>
        </section>
        <IssueList labels={labels} issues={issues} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || issues.length > 0} onClick={onTurnOn}>
            {busy ? uiText('watch_turning_on') : uiText('watch_turn_on')}
          </Button>
          <Button variant="outline" disabled={busy} onClick={onBack}>
            {uiText('watch_back_to_edit')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
