import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import type { AdminProgramPlan, AdminProgramRoster } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

/** Generous waits: the shared devbox runs these under heavy load. */
const SLOW = { timeout: 15_000 };

Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});

const TRIBU = '22222222-2222-4222-8222-222222222222';
const AUDIT = '44444444-4444-4444-8444-444444444444';

const roster: AdminProgramRoster = {
  month: '2026-12',
  brands: [
    {
      brand_id: TRIBU,
      brand_name: 'Tribu',
      program: 'program-grant',
      monthly_grant_usd: 20,
      active: true,
      starts_month: '2027-01-01',
      created_at: '2026-12-01T00:00:00Z',
      granted_this_month: false,
      balance_usd: 12.5,
    },
  ],
};

const unenrollPlan: AdminProgramPlan = {
  action: 'program_unenroll',
  applied: false,
  fingerprint: 'fp-1',
  brands: [{ id: TRIBU, name: 'Tribu' }],
  changes: [{ kind: 'program_deactivate', brand_id: TRIBU, program: 'program-grant' }],
  warnings: [],
  audit_id: null,
};

const loadProgramRosterAction = vi.fn(async () => ({ ok: true as const, data: roster }));
const previewProgramAction = vi.fn(async (..._args: unknown[]) => ({
  ok: true as const,
  data: unenrollPlan,
}));
const applyProgramAction = vi.fn(async (..._args: unknown[]) => ({
  ok: true as const,
  data: { ...unenrollPlan, applied: true, audit_id: AUDIT },
}));
const setupTrialAction = vi.fn();
const revokeTrialInviteAction = vi.fn();

mock.module('@/app/[locale]/(post-auth)/admin/programActions', () => ({
  loadProgramRosterAction,
  previewProgramAction,
  applyProgramAction,
  setupTrialAction,
  revokeTrialInviteAction,
}));

const { ProgramsTab, buildProgramWrite } = await import('./ProgramsTab');

const EMPTY = {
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

describe('buildProgramWrite', () => {
  it('maps each action to the SQL write and normalizes YYYY-MM', () => {
    expect(
      buildProgramWrite('program_enroll', { ...EMPTY, brand: TRIBU, startsMonth: '2027-02' }),
    ).toEqual({
      action: 'program_enroll',
      brand_id: TRIBU,
      starts_month: '2027-02-01',
    });
    expect(buildProgramWrite('brand_merge', { ...EMPTY, from: TRIBU, into: AUDIT })).toEqual({
      action: 'brand_merge',
      from_brand_id: TRIBU,
      into_brand_id: AUDIT,
    });
    expect(buildProgramWrite('program_swap', { ...EMPTY, from: TRIBU })).toBeNull();
    expect(buildProgramWrite('program_undo', { ...EMPTY, auditId: ` ${AUDIT} ` })).toEqual({
      action: 'program_undo',
      audit_id: AUDIT,
    });
  });
});

describe('ProgramsTab', () => {
  beforeEach(() => {
    loadProgramRosterAction.mockClear();
    previewProgramAction.mockClear();
    applyProgramAction.mockClear();
  });
  afterEach(cleanup);

  it('previews a removal from the roster, applies the previewed fingerprint, and offers undo', async () => {
    render(<ProgramsTab brands={[]} />);
    await screen.findByText('Tribu', undefined, SLOW);

    fireEvent.click(
      within(screen.getByTestId(`program-row-${TRIBU}`)).getByRole('button', { name: 'Remove' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(
      () =>
        expect(previewProgramAction).toHaveBeenCalledWith(
          { action: 'program_unenroll', brand_id: TRIBU },
          '',
        ),
      SLOW,
    );
    await screen.findByText(/Remove “Tribu” from program-grant/, undefined, SLOW);

    const apply = screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement;
    await waitFor(() => expect(apply.disabled).toBe(false), SLOW);
    fireEvent.click(apply);
    await screen.findByText('Apply this change?', undefined, SLOW);
    fireEvent.click(screen.getAllByText('Apply').at(-1) as HTMLElement);
    await waitFor(
      () =>
        expect(applyProgramAction).toHaveBeenCalledWith(
          { action: 'program_unenroll', brand_id: TRIBU },
          'fp-1',
          '',
        ),
      SLOW,
    );
    await screen.findByText(`Applied. Audit record ${AUDIT}.`, undefined, SLOW);

    fireEvent.click(screen.getByRole('button', { name: 'Undo this' }));
    await waitFor(
      () =>
        expect(previewProgramAction).toHaveBeenLastCalledWith(
          { action: 'program_undo', audit_id: AUDIT },
          '',
        ),
      SLOW,
    );
  }, 60_000);

  it('names a refusal instead of applying', async () => {
    previewProgramAction.mockImplementationOnce(async () => ({
      ok: false as const,
      refusal: 'owner_mismatch',
      detail: null,
    }));
    render(<ProgramsTab brands={[]} />);
    await screen.findByText('Tribu', undefined, SLOW);
    fireEvent.click(
      within(screen.getByTestId(`program-row-${TRIBU}`)).getByRole('button', { name: 'Remove' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await screen.findByText('Both brands need the same owner to be merged.', undefined, SLOW);
    expect(applyProgramAction).not.toHaveBeenCalled();
  }, 60_000);
});
