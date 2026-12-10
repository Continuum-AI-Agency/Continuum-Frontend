// Not served, no move.
//
// The solver ranks ad sets on what their windows bought. An entity that has served nothing for
// days still carries a 14-day window full of the days BEFORE it went dark, and the solver read
// that window as current: on 2026-10-31 Easy Fit 2026's Google account had been suspended since
// 10-26 (every ENABLED campaign serving SUSPENDED, nothing shown for 5 days), and the cycle still
// proposed "Move budget to earn 5.21 more leads/day" from Search to PMax — a High-impact SCALE on
// an account that could not show one ad (PP-DT-B-dark-account-window-frozen-on-last-delivering-week).
//
// An entity the delivery read calls dark now HOLDS its budget, on any platform: its numbers are
// not about it, so no budget moves toward or away from it. The why stays beside it — Meta's D2
// card, Google's G12 card — and the read itself rides on the item.
import { describe, expect, test } from 'bun:test';
import type { AdSetSnapshot, DailyMetrics, WindowMetrics } from '../src/index';
import { countDarkDays, readDelivery, runCycle } from '../src/index';

const ASOF = '2026-10-31';

const win = (spend: number, leads: number, impressions: number): WindowMetrics => ({
  spend,
  purchases: 0,
  addToCarts: 0,
  clicks: Math.round(impressions / 20),
  impressions,
  leads,
});

/** Easy Fit 2026's two ENABLED campaigns as the 10-31 cycle read them (their google_snapshots
 *  windows, verbatim): started 2026-10-06, d14 still holds 10-17..10-25, the 7 days (10-24..10-30)
 *  hold two days of delivery, the last 3 days nothing. Google reported 5 dark days; the snapshot
 *  carries no daily series (Google never sends one to the engine), so the darkness arrives as
 *  the platform's own count. Prod's cycle moved 80 MXN/day from Search to PMax on these. */
function googleCampaign(
  id: string,
  name: string,
  currentBudget: number,
  d7: WindowMetrics,
  d14: WindowMetrics,
  darkDays: number | null,
  automation: 'pmax' | 'manual',
): AdSetSnapshot {
  return {
    id,
    name,
    status: 'active',
    currentBudget,
    ageDays: 25,
    kpiField: 'leads',
    platform: 'google_ads',
    level: 'campaign',
    automation,
    windows: { d3: win(0, 0, 0), d7, d14 },
    ...(darkDays === null ? {} : { delivery: { darkDays } }),
  };
}

const pmax = (darkDays: number | null) =>
  googleCampaign(
    '24321868026',
    'PMax | Octubre | Easy Fit | Leads',
    320,
    win(151.288331, 17, 4189),
    win(2561.928329, 174, 36423),
    darkDays,
    'pmax',
  );
const search = (darkDays: number | null) =>
  googleCampaign(
    '24321097869',
    'Search | Octubre | Easy Fit',
    350,
    win(288.56658, 1, 1360),
    win(1756.821805, 5, 13082),
    darkDays,
    'manual',
  );

const itemOf = (r: ReturnType<typeof runCycle>, id: string) => {
  const item = r.reallocation.items.find((i) => i.id === id);
  if (!item) throw new Error(`no item ${id}`);
  return item;
};

const cycle = (snapshots: AdSetSnapshot[]) =>
  runCycle(snapshots, {
    mode: 'efficiency',
    objective: 'lead',
    asOf: ASOF,
    config: { cpaTarget: 99, currency: 'MXN' },
  });

describe('runCycle — an entity that is not being served holds its budget', () => {
  test('a Google account dark for 5 days (Easy Fit 2026, 10-31) gets no budget move at all', () => {
    const r = cycle([pmax(5), search(5)]);
    for (const id of ['24321868026', '24321097869']) {
      const item = itemOf(r, id);
      expect(item.finalBudget).toBe(item.currentBudget);
      expect(item.changeAbs).toBe(0);
      expect(item.freeze).toBe(true);
      expect(item.delivery?.state).toBe('dark');
      expect(item.delivery?.darkDays).toBe(5);
    }
    expect(r.reallocation.allocatedTotal).toBeCloseTo(670, 6);
  });

  test('the same two campaigns while they serve are still reallocated: the hold is about delivery', () => {
    const r = cycle([pmax(0), search(0)]);
    const moved = r.reallocation.items.filter((i) => i.changeAbs !== 0);
    expect(moved.length).toBeGreaterThan(0);
  });

  test('one dark campaign is held while the serving ones move among themselves', () => {
    const serving = googleCampaign(
      '24321868027',
      'Search | Brand',
      200,
      win(700, 40, 9000),
      win(1400, 80, 18000),
      0,
      'manual',
    );
    const r = cycle([pmax(0), search(5), serving]);
    const dark = itemOf(r, '24321097869');
    expect(dark.finalBudget).toBe(350);
    expect(dark.freeze).toBe(true);
    expect(r.reallocation.allocatedTotal).toBeCloseTo(870, 6);
  });

  test('a Meta ad set dark with spend in its 14 days is held too, and D2 still names it', () => {
    const daily: DailyMetrics[] = [];
    for (let back = 14; back >= 1; back -= 1) {
      const at = new Date(`${ASOF}T00:00:00Z`);
      at.setUTCDate(at.getUTCDate() - back);
      const live = back > 5;
      daily.push({
        date: at.toISOString().slice(0, 10),
        ...win(live ? 100 : 0, live ? 4 : 0, live ? 2000 : 0),
      });
    }
    const darkMeta: AdSetSnapshot = {
      id: 'meta-dark',
      status: 'active',
      currentBudget: 100,
      ageDays: 40,
      kpiField: 'leads',
      windows: { d3: win(0, 0, 0), d7: win(200, 8, 4000), d14: win(900, 36, 18000) },
      daily,
      delivery: { blockers: [] },
    };
    const metaLive: AdSetSnapshot = {
      id: 'meta-live',
      status: 'active',
      currentBudget: 100,
      ageDays: 40,
      kpiField: 'leads',
      windows: { d3: win(300, 3, 6000), d7: win(700, 7, 14000), d14: win(1400, 14, 28000) },
    };
    const r = cycle([darkMeta, metaLive]);
    expect(itemOf(r, 'meta-dark').finalBudget).toBe(100);
    expect(itemOf(r, 'meta-dark').freeze).toBe(true);
    expect(r.recommendations.some((x) => x.trigger === 'D2_dark_with_budget')).toBe(true);
  });
});

describe('the delivery read — a platform that counts its own dark days', () => {
  test("with no daily series, the platform's count is the read", () => {
    const read = readDelivery(search(5), ASOF);
    expect(read.darkDays).toBe(5);
    expect(read.state).toBe('dark');
  });

  test('a daily series, when carried, still wins over any reported count', () => {
    const snapshot: AdSetSnapshot = {
      ...search(9),
      daily: [{ date: '2026-10-30', ...win(10, 0, 100) }],
    };
    expect(countDarkDays(snapshot, ASOF)).toBe(0);
    expect(readDelivery(snapshot, ASOF).state).toBe('serving');
  });

  test('no series and no count stays unknown — serving, never dark', () => {
    const read = readDelivery(search(null), ASOF);
    expect(read.darkDays).toBeNull();
    expect(read.state).toBe('serving');
  });
});
