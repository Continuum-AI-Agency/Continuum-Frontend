import { describe, expect, it } from 'bun:test';
import {
  adoptBrandRecord,
  adoptRowCompletion,
  adoptRowLogo,
  adoptRowName,
  canPersistBrandRecord,
  completedAtToPersist,
} from './brandRecordGuard';
import { createDefaultOnboardingState } from './state';

describe('canPersistBrandRecord', () => {
  it('allows persistence when the brand row does not exist yet (new brand)', () => {
    expect(canPersistBrandRecord(null, 'user-1')).toBe(true);
  });

  it('allows the creator to persist global fields on an existing brand', () => {
    expect(canPersistBrandRecord({ created_by: 'user-1' }, 'user-1')).toBe(true);
  });

  it('blocks a non-creator (invited member) from writing the brand record', () => {
    // The bug: an invited viewer/admin opening the brand overwrote brand_name
    // with "<their-name>'s Brand". They must be read-only on the brand row.
    expect(canPersistBrandRecord({ created_by: 'owner-1' }, 'viewer-2')).toBe(false);
  });

  it('blocks writes when the creator is unknown (defensive)', () => {
    expect(canPersistBrandRecord({ created_by: null }, 'user-1')).toBe(false);
  });
});

describe('adoptBrandRecord', () => {
  const minted = createDefaultOnboardingState({
    id: 'owner-1',
    email: 'duane@continuumai.agency',
  } as Parameters<typeof createDefaultOnboardingState>[0]);

  it("keeps a provisioned brand's name and settings instead of the minted default", () => {
    const adopted = adoptBrandRecord(minted, {
      brand_name: 'Trading Hearts — Pilot Sandbox',
      logo_path: 'logos/th.png',
      completed_at: null,
      email_report_opt_in: false,
    });
    expect(minted.brand.name).toBe("duane's Brand");
    expect(adopted.brand.name).toBe('Trading Hearts — Pilot Sandbox');
    expect(adopted.brand.logoPath).toBe('logos/th.png');
    expect(adopted.emailReportOptIn).toBe(false);
    expect(adopted.completedAt).toBeNull();
  });

  it('carries a completed brand through so onboarding does not reopen it', () => {
    const adopted = adoptBrandRecord(minted, {
      brand_name: 'Acme',
      logo_path: null,
      completed_at: '2026-11-01T00:00:00.000Z',
      email_report_opt_in: null,
    });
    expect(adopted.completedAt).toBe('2026-11-01T00:00:00.000Z');
    expect(adopted.emailReportOptIn).toBe(true);
  });

  it('falls back to the minted name when the row has none', () => {
    const adopted = adoptBrandRecord(minted, {
      brand_name: '  ',
      logo_path: null,
      completed_at: null,
      email_report_opt_in: true,
    });
    expect(adopted.brand.name).toBe("duane's Brand");
  });
});

describe('adoptRowLogo', () => {
  const state = createDefaultOnboardingState();
  const withLogo = { ...state, brand: { ...state.brand, logoPath: 'b/branding/logo.png' } };

  it('takes a logo set elsewhere (Library, Settings by another admin) into the state', () => {
    expect(adoptRowLogo(withLogo, 'b/branding/logo.jpg').brand.logoPath).toBe(
      'b/branding/logo.jpg',
    );
  });

  it('takes a cleared logo too, so the stale one is not written back', () => {
    expect(adoptRowLogo(withLogo, null).brand.logoPath).toBeNull();
  });

  it('returns the same state when the row already agrees', () => {
    expect(adoptRowLogo(withLogo, 'b/branding/logo.png')).toBe(withLogo);
  });
});

describe('adoptRowCompletion', () => {
  const state = createDefaultOnboardingState();
  const COMPLETED = '2026-11-20T22:48:17.841Z';

  it("takes the brand's completion into a teammate's state that never finished", () => {
    expect(adoptRowCompletion(state, COMPLETED).completedAt).toBe(COMPLETED);
  });

  it('keeps the state as it is while the brand is not complete', () => {
    expect(adoptRowCompletion(state, null)).toBe(state);
  });

  it("keeps the member's own completion when both have one", () => {
    const own = { ...state, completedAt: '2026-11-21T10:00:00.000Z' };
    expect(adoptRowCompletion(own, COMPLETED)).toBe(own);
  });
});

describe('completedAtToPersist', () => {
  const COMPLETED = '2026-11-20T22:48:17.841Z';

  it('never clears a completed brand from a state that has not completed', () => {
    expect(completedAtToPersist(null, COMPLETED)).toBe(COMPLETED);
    expect(completedAtToPersist(undefined, COMPLETED)).toBe(COMPLETED);
  });

  it("writes the state's completion onto a brand that has none", () => {
    expect(completedAtToPersist(COMPLETED, null)).toBe(COMPLETED);
  });

  it('leaves an incomplete brand incomplete', () => {
    expect(completedAtToPersist(null, null)).toBeNull();
  });
});

describe('adoptRowName', () => {
  const state = createDefaultOnboardingState({
    id: 'creator-1',
    email: 'creator@example.com',
  } as Parameters<typeof createDefaultOnboardingState>[0]);

  it("takes the row's name over the creator's stale default, so a rename by an admin sticks", () => {
    const stale = { ...state, brand: { ...state.brand, name: "creator's Brand" } };
    expect(adoptRowName(stale, 'Acme').brand.name).toBe('Acme');
  });

  it('returns the same state when the names already agree', () => {
    const same = { ...state, brand: { ...state.brand, name: 'Acme' } };
    expect(adoptRowName(same, 'Acme')).toBe(same);
  });

  it('keeps the state name when the row has none', () => {
    const named = { ...state, brand: { ...state.brand, name: 'Acme' } };
    expect(adoptRowName(named, null)).toBe(named);
    expect(adoptRowName(named, '  ')).toBe(named);
  });
});
