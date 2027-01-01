'use client';

import {
  type AdminProgramChange,
  type AdminProgramPlan,
  type AdminProgramRefusal,
  type AdminProgramRoster,
  type AdminProgramWarning,
  type AdminTrialSetupRequest,
  adminTrialSetupRequestSchema,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import {
  applyProgramAction,
  loadProgramRosterAction,
  type ProgramWrite,
  previewProgramAction,
  revokeTrialInviteAction,
  setupTrialAction,
} from '@/app/[locale]/(post-auth)/admin/programActions';
import { AdminActionConfirmation } from '@/components/admin/AdminActionConfirmation';
import type { AdminBrandOption } from '@/components/admin/adminUserTypes';
import { BrandTransferCombobox } from '@/components/admin/BrandTransferCombobox';
import { RefreshCw, Spinner, Undo2 } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { intlNumberLocale } from '@/lib/format/numberLocale';

// Programme administration for staff (the city programme's weekly enrol / remove / swap /
// merge / trial requests). Every write is preview → confirm → applied by the same SQL
// function the MCP tool uses, which writes the audit row the "Undo this" button reverses.

export type ProgramMode =
  | 'program_enroll'
  | 'program_unenroll'
  | 'program_swap'
  | 'brand_merge'
  | 'program_undo'
  | 'trial';

const MODES: ProgramMode[] = [
  'program_enroll',
  'program_unenroll',
  'program_swap',
  'brand_merge',
  'program_undo',
  'trial',
];

type FormState = {
  brand: string;
  from: string;
  to: string;
  into: string;
  startsMonth: string;
  auditId: string;
  reason: string;
  trialName: string;
  trialEmail: string;
  trialCredits: string;
};

const EMPTY_FORM: FormState = {
  brand: '',
  from: '',
  to: '',
  into: '',
  startsMonth: '',
  auditId: '',
  reason: '',
  trialName: '',
  trialEmail: '',
  trialCredits: '20',
};

type Notice =
  | { tone: 'ok'; text: string; auditId?: string; trial?: { brandId: string; email: string } }
  | { tone: 'error'; text: string };

/** YYYY-MM → YYYY-MM-01; anything else is passed through for the SQL to refuse. */
function monthArg(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return /^\d{4}-\d{2}$/.test(trimmed) ? `${trimmed}-01` : trimmed;
}

export function buildProgramWrite(mode: ProgramMode, form: FormState): ProgramWrite | null {
  switch (mode) {
    case 'program_enroll':
      return form.brand
        ? { action: mode, brand_id: form.brand, starts_month: monthArg(form.startsMonth) }
        : null;
    case 'program_unenroll':
      return form.brand ? { action: mode, brand_id: form.brand } : null;
    case 'program_swap':
      return form.from && form.to
        ? {
            action: mode,
            from_brand_id: form.from,
            to_brand_id: form.to,
            starts_month: monthArg(form.startsMonth),
          }
        : null;
    case 'brand_merge':
      return form.from && form.into
        ? { action: mode, from_brand_id: form.from, into_brand_id: form.into }
        : null;
    case 'program_undo':
      return form.auditId.trim() ? { action: mode, audit_id: form.auditId.trim() } : null;
    case 'trial':
      return null;
  }
}

type ProgramsTabProps = { brands: AdminBrandOption[] };

export function ProgramsTab({ brands }: ProgramsTabProps) {
  const uiText = useTranslations('admin');
  const locale = useLocale();
  const [roster, setRoster] = useState<AdminProgramRoster | null>(null);
  const [mode, setMode] = useState<ProgramMode>('program_enroll');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [preview, setPreview] = useState<{ write: ProgramWrite; plan: AdminProgramPlan } | null>(
    null,
  );
  const [trialPreview, setTrialPreview] = useState<AdminTrialSetupRequest | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState<{
    refusal: AdminProgramRefusal | 'unknown';
    detail: string | null;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const money = useMemo(
    () => new Intl.NumberFormat(intlNumberLocale(locale), { style: 'currency', currency: 'USD' }),
    [locale],
  );
  const names = useMemo(() => {
    const map = new Map(brands.map((brand) => [brand.id, brand.brand_name]));
    for (const row of roster?.brands ?? []) map.set(row.brand_id, row.brand_name ?? row.brand_id);
    for (const brand of preview?.plan.brands ?? []) map.set(brand.id, brand.name ?? brand.id);
    return map;
  }, [brands, roster, preview]);
  const name = (id?: string) => (id ? `“${names.get(id) ?? id}”` : '');

  const refusalText = (refusal: AdminProgramRefusal | 'unknown', detail: string | null) =>
    uiText(`programs_refusal_${refusal}`, { detail: detail ?? '' });

  // The load names no translator: a dependency that changes identity would reload forever.
  const refresh = useCallback(() => {
    startTransition(async () => {
      const result = await loadProgramRosterAction();
      if (result.ok) {
        setRoster(result.data);
        setLoadError(null);
      } else setLoadError({ refusal: result.refusal, detail: result.detail });
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const update = (patch: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...patch }));
    setPreview(null);
    setTrialPreview(null);
  };

  const choose = (next: ProgramMode, patch: Partial<FormState> = {}) => {
    setMode(next);
    setForm({ ...EMPTY_FORM, ...patch });
    setPreview(null);
    setTrialPreview(null);
    setNotice(null);
  };

  const runPreview = (write: ProgramWrite) => {
    startTransition(async () => {
      const result = await previewProgramAction(write, form.reason);
      if (result.ok) setPreview({ write, plan: result.data });
      else setNotice({ tone: 'error', text: refusalText(result.refusal, result.detail) });
    });
  };

  const onPreview = () => {
    setNotice(null);
    if (mode === 'trial') {
      const parsed = adminTrialSetupRequestSchema.safeParse({
        brand_name: form.trialName,
        owner_email: form.trialEmail,
        credits_usd: Number(form.trialCredits),
      });
      if (parsed.success) setTrialPreview(parsed.data);
      else
        setNotice({
          tone: 'error',
          text: refusalText('invalid_argument', parsed.error.issues[0]?.message ?? null),
        });
      return;
    }
    const write = buildProgramWrite(mode, form);
    if (write) runPreview(write);
  };

  const onApply = () => {
    startTransition(async () => {
      if (mode === 'trial' && trialPreview) {
        const result = await setupTrialAction(trialPreview);
        setTrialPreview(null);
        if (!result.ok) {
          setNotice({ tone: 'error', text: refusalText(result.refusal, result.detail) });
          return;
        }
        const outcome = result.data;
        setNotice(
          outcome.status === 'done'
            ? {
                tone: 'ok',
                text: uiText('programs_trial_done', { brandId: outcome.brandId }),
                trial: { brandId: outcome.brandId, email: trialPreview.owner_email },
              }
            : {
                tone: 'error',
                text: uiText('programs_trial_partial', {
                  step: outcome.failed,
                  error: outcome.error,
                  brandId: outcome.brandId,
                }),
              },
        );
        return;
      }
      if (!preview) return;
      const result = await applyProgramAction(preview.write, preview.plan.fingerprint, form.reason);
      setPreview(null);
      if (!result.ok) {
        setNotice({ tone: 'error', text: refusalText(result.refusal, result.detail) });
        return;
      }
      const auditId = result.data.audit_id ?? undefined;
      setNotice({
        tone: 'ok',
        text: uiText('programs_applied', { auditId: auditId ?? '' }),
        ...(result.data.action === 'program_undo' ? {} : { auditId }),
      });
      const rosterResult = await loadProgramRosterAction();
      if (rosterResult.ok) setRoster(rosterResult.data);
    });
  };

  const undoThis = (auditId: string) => {
    choose('program_undo', { auditId });
    runPreview({ action: 'program_undo', audit_id: auditId });
  };

  const revokeTrial = (brandId: string, email: string) => {
    startTransition(async () => {
      const result = await revokeTrialInviteAction(brandId, email);
      setNotice(
        result.ok
          ? { tone: 'ok', text: uiText('programs_trial_undo_done', { email }) }
          : { tone: 'error', text: refusalText(result.refusal, result.detail) },
      );
    });
  };

  const changeText = (change: AdminProgramChange) => {
    const usd = money.format(change.amount_usd ?? change.monthly_grant_usd ?? 0);
    const params = {
      brand: name(change.brand_id),
      from: name(change.from_brand_id),
      to: name(change.to_brand_id),
      program: change.program ?? '',
      usd,
      credits: Math.round((change.monthly_grant_usd ?? change.amount_usd ?? 0) * 100),
      month: change.starts_month?.slice(0, 7) ?? '',
      plan: change.plan_code ?? '',
      product: change.product ?? '',
      addon: change.addon ?? '',
      wallet: change.wallet ?? '',
      part: change.part ?? '',
    };
    return uiText(`programs_change_${change.kind}`, params);
  };

  const warningText = (warning: AdminProgramWarning) =>
    uiText(`programs_warning_${warning.code}`, {
      brand: name(warning.brand_id),
      month: warning.month ?? '',
      usd: money.format(warning.amount_usd ?? 0),
      plan: warning.plan_code ?? '',
    });

  const previewLines: string[] = trialPreview
    ? [
        uiText('programs_trial_preview_create', { name: trialPreview.brand_name }),
        uiText('programs_trial_preview_invite', { email: trialPreview.owner_email }),
        uiText('programs_trial_preview_grant', {
          usd: money.format(trialPreview.credits_usd),
          credits: Math.round(trialPreview.credits_usd * 100),
        }),
        uiText('programs_trial_preview_undo'),
      ]
    : (preview?.plan.changes.map(changeText) ?? []);
  const previewWarnings = preview?.plan.warnings.map(warningText) ?? [];
  const canApply = Boolean(trialPreview || preview);

  const active = roster?.brands.filter((row) => row.active).length ?? 0;
  const inactive = (roster?.brands.length ?? 0) - active;

  const brandPicker = (field: 'brand' | 'from' | 'to' | 'into', label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`programs-${field}`}>{label}</Label>
      <BrandTransferCombobox
        id={`programs-${field}`}
        brands={brands}
        value={form[field]}
        onChange={(brandId) => update({ [field]: brandId })}
        placeholder={uiText('programs_pick_brand')}
      />
    </div>
  );

  return (
    <div className="space-y-4" data-testid="admin-programs-panel">
      <div className="flex flex-col gap-3 rounded-lg border border-subtle bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{uiText('programs_title')}</h2>
          <p className="text-xs text-muted-foreground">
            {uiText('programs_subtitle', { active, inactive, month: roster?.month ?? '' })}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={pending}>
          {pending ? <Spinner className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {uiText('programs_refresh')}
        </Button>
      </div>

      {loadError && (
        <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
          {refusalText(loadError.refusal, loadError.detail)}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-2 rounded-lg border border-subtle bg-surface p-3">
          <h3 className="text-sm font-semibold text-foreground">
            {uiText('programs_roster_heading')}
          </h3>
          {roster && roster.brands.length === 0 ? (
            <p className="text-sm text-muted-foreground">{uiText('programs_roster_empty')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{uiText('programs_col_brand')}</TableHead>
                  <TableHead>{uiText('programs_col_status')}</TableHead>
                  <TableHead>{uiText('programs_col_starts')}</TableHead>
                  <TableHead>{uiText('programs_col_monthly')}</TableHead>
                  <TableHead>{uiText('programs_col_this_month')}</TableHead>
                  <TableHead>{uiText('programs_col_balance')}</TableHead>
                  <TableHead>{uiText('programs_col_actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(roster?.brands ?? []).map((row) => (
                  <TableRow key={row.brand_id} data-testid={`program-row-${row.brand_id}`}>
                    <TableCell className="max-w-[240px] break-words">
                      {row.brand_name ?? row.brand_id}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.active ? 'default' : 'outline'}>
                        {uiText(row.active ? 'programs_status_active' : 'programs_status_inactive')}
                      </Badge>
                    </TableCell>
                    <TableCell>{row.starts_month.slice(0, 7)}</TableCell>
                    <TableCell>{money.format(row.monthly_grant_usd)}</TableCell>
                    <TableCell>
                      {uiText(row.granted_this_month ? 'programs_granted' : 'programs_not_yet')}
                    </TableCell>
                    <TableCell>{money.format(row.balance_usd)}</TableCell>
                    <TableCell>
                      {row.active ? (
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => choose('program_unenroll', { brand: row.brand_id })}
                          >
                            {uiText('programs_row_remove')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => choose('program_swap', { from: row.brand_id })}
                          >
                            {uiText('programs_row_swap')}
                          </Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <aside className="space-y-3 rounded-lg border border-subtle bg-surface p-3">
          <fieldset className="flex flex-wrap gap-1" aria-label={uiText('programs_action_label')}>
            {MODES.map((option) => (
              <Button
                key={option}
                size="sm"
                variant={option === mode ? 'default' : 'outline'}
                aria-pressed={option === mode}
                onClick={() => choose(option)}
              >
                {uiText(`programs_action_${option}`)}
              </Button>
            ))}
          </fieldset>

          {(mode === 'program_enroll' || mode === 'program_unenroll') &&
            brandPicker('brand', uiText('programs_field_brand'))}
          {(mode === 'program_swap' || mode === 'brand_merge') &&
            brandPicker('from', uiText('programs_field_from'))}
          {mode === 'program_swap' && brandPicker('to', uiText('programs_field_to'))}
          {mode === 'brand_merge' && brandPicker('into', uiText('programs_field_into'))}
          {(mode === 'program_enroll' || mode === 'program_swap') && (
            <div className="space-y-1">
              <Label htmlFor="programs-starts">{uiText('programs_field_starts_month')}</Label>
              <Input
                id="programs-starts"
                placeholder="2027-01"
                value={form.startsMonth}
                onChange={(event) => update({ startsMonth: event.target.value })}
              />
            </div>
          )}
          {mode === 'program_undo' && (
            <div className="space-y-1">
              <Label htmlFor="programs-audit">{uiText('programs_field_audit_id')}</Label>
              <Input
                id="programs-audit"
                value={form.auditId}
                onChange={(event) => update({ auditId: event.target.value })}
              />
            </div>
          )}
          {mode === 'trial' && (
            <>
              <div className="space-y-1">
                <Label htmlFor="programs-trial-name">{uiText('programs_field_trial_brand')}</Label>
                <Input
                  id="programs-trial-name"
                  value={form.trialName}
                  onChange={(event) => update({ trialName: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="programs-trial-email">{uiText('programs_field_trial_email')}</Label>
                <Input
                  id="programs-trial-email"
                  type="email"
                  value={form.trialEmail}
                  onChange={(event) => update({ trialEmail: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="programs-trial-credits">
                  {uiText('programs_field_trial_credits')}
                </Label>
                <Input
                  id="programs-trial-credits"
                  inputMode="decimal"
                  value={form.trialCredits}
                  onChange={(event) => update({ trialCredits: event.target.value })}
                />
              </div>
            </>
          )}
          {mode !== 'trial' && (
            <div className="space-y-1">
              <Label htmlFor="programs-reason">{uiText('programs_field_reason')}</Label>
              <Input
                id="programs-reason"
                value={form.reason}
                onChange={(event) => update({ reason: event.target.value })}
              />
            </div>
          )}

          <Button
            variant="outline"
            onClick={onPreview}
            disabled={pending || (mode !== 'trial' && !buildProgramWrite(mode, form))}
          >
            {uiText('programs_preview')}
          </Button>

          <div className="space-y-2 rounded-md border border-subtle p-2" aria-live="polite">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground">
              {uiText('programs_preview_heading')}
            </h4>
            {previewLines.length === 0 ? (
              <p className="text-xs text-muted-foreground">{uiText('programs_preview_empty')}</p>
            ) : (
              <ul className="space-y-1 text-sm" data-testid="programs-preview">
                {previewLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {previewWarnings.map((line) => (
                  <li key={line} className="text-amber-600 dark:text-amber-400">
                    {line}
                  </li>
                ))}
              </ul>
            )}
            {canApply && (
              <AdminActionConfirmation
                trigger={<Button disabled={pending}>{uiText('programs_apply')}</Button>}
                title={uiText('programs_confirm_title')}
                description={
                  trialPreview
                    ? uiText('programs_trial_confirm_description')
                    : uiText('programs_confirm_description', { count: previewLines.length })
                }
                confirmLabel={uiText('programs_apply')}
                onConfirm={onApply}
              />
            )}
          </div>

          {notice && (
            <div
              role={notice.tone === 'error' ? 'alert' : 'status'}
              className={`space-y-2 rounded-md p-2 text-sm ${notice.tone === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'}`}
            >
              <p className="break-words">{notice.text}</p>
              {notice.tone === 'ok' && notice.auditId && (
                <Button size="sm" variant="outline" onClick={() => undoThis(notice.auditId ?? '')}>
                  <Undo2 className="size-4" />
                  {uiText('programs_undo_this')}
                </Button>
              )}
              {notice.tone === 'ok' && notice.trial && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    notice.trial && revokeTrial(notice.trial.brandId, notice.trial.email)
                  }
                >
                  <Undo2 className="size-4" />
                  {uiText('programs_trial_undo')}
                </Button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
