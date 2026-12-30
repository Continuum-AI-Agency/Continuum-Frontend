import { describe, expect, it } from 'bun:test';
import {
  HOME_OBJECTIVE_METRICS,
  type HomeObjective,
  type HomeProfileRow,
} from '@continuum/contracts';
import type { HomeAdAccount } from '@/lib/home/homeAccounts';
import { googleOverviewForHome, type HomeAccountOverview } from '@/lib/home/homeOverviewModel';
import {
  GOOGLE_ACCOUNT,
  GOOGLE_READS,
  goalTarget,
  MTD_NOW,
  MTD_WINDOW,
  MXN_ACCOUNT,
  MXN_OVERVIEW,
  MXN_WEEK_OVERVIEW,
  USD_ACCOUNT,
  USD_OVERVIEW,
} from './__fixtures__/monthToDate';
import {
  boardGoalMetric,
  type GoalAccountRead,
  type GoalLoad,
  goalActiveTarget,
  goalFigure,
  goalObjectives,
  goalTileView,
  goalWindowLabel,
  monthToDateWindow,
} from './goalModel';
import { goalTargetPeriod } from './goalTargetModel';

const objective = (
  metric: HomeObjective['metric'],
  role: HomeObjective['role'] = 'primary',
): HomeObjective => ({ id: metric, label: metric, metric, role });

const mxn: GoalAccountRead = { account: MXN_ACCOUNT, overview: MXN_OVERVIEW };
const usd: GoalAccountRead = { account: USD_ACCOUNT, overview: USD_OVERVIEW };
const google: GoalAccountRead = {
  account: GOOGLE_ACCOUNT,
  overview: googleOverviewForHome(GOOGLE_READS),
};

const savedRow = (objectives: HomeObjective[]): HomeProfileRow => ({
  brand_id: 'b1',
  scope: 'brand',
  objectives,
  source: 'user',
});

describe('monthToDateWindow', () => {
  it('runs from the 1st of the month through yesterday', () => {
    expect(monthToDateWindow(MTD_NOW, 'UTC')).toEqual(MTD_WINDOW);
  });

  it('has no window on the 1st: the month has no complete day yet', () => {
    expect(monthToDateWindow(new Date('2026-11-01T18:00:00Z'), 'UTC')).toBeNull();
  });

  it('reads the calendar day in the zone it is given', () => {
    // 02:00 UTC on Nov 2 is still Nov 1 in Mexico City: no complete day there yet.
    expect(monthToDateWindow(new Date('2026-11-02T02:00:00Z'), 'America/Mexico_City')).toBeNull();
    expect(monthToDateWindow(new Date('2026-11-02T02:00:00Z'), 'UTC')).toEqual({
      since: '2026-11-01',
      until: '2026-11-01',
    });
  });

  it('names the days it covers', () => {
    expect(goalWindowLabel(MTD_WINDOW)).toBe('Nov 1 – Nov 2');
    expect(goalWindowLabel({ since: '2026-11-01', until: '2026-11-01' })).toBe('Nov 1');
    expect(goalWindowLabel(MTD_WINDOW, 'es')).toBe('1 nov – 2 nov');
  });

  it('crosses a month boundary only to name yesterday', () => {
    expect(monthToDateWindow(new Date('2026-12-31T12:00:00Z'), 'UTC')).toEqual({
      since: '2026-12-01',
      until: '2026-12-30',
    });
  });
});

describe('goalFigure', () => {
  it('never adds money across currencies: one amount per currency, the lead one first', () => {
    const figure = goalFigure(objective('purchase_value'), [mxn, usd]);
    expect(figure.unit).toBe('currency');
    expect(figure.amounts.map(({ currency, value }) => [currency, value])).toEqual([
      ['MXN', 5400],
      ['USD', 300],
    ]);
    expect(figure.amounts.some((amount) => amount.value === 5700)).toBe(false);
  });

  it('leads with the currency most spending accounts use, whatever order they were read in', () => {
    const mxnTwo: GoalAccountRead = {
      account: { ...MXN_ACCOUNT, id: 'act_1003', name: 'Marca Uno MX 2' },
      overview: MXN_OVERVIEW,
    };
    const figure = goalFigure(objective('spend'), [usd, mxn, mxnTwo]);
    expect(figure.amounts.map(({ currency, value }) => [currency, value])).toEqual([
      ['MXN', 6241],
      ['USD', 120],
    ]);
  });

  it('sums a count across accounts in different currencies', () => {
    const figure = goalFigure(objective('leads'), [mxn, usd]);
    expect(figure.amounts).toHaveLength(1);
    expect(figure.amounts[0]).toMatchObject({ currency: null, value: 16, accountCount: 2 });
    expect(figure.amounts[0]?.series).toEqual([7, 9]);
  });

  it('counts a Google account through its result bucket', () => {
    const expected = (GOOGLE_READS.leads.trends ?? []).reduce(
      (sum, day) => sum + (day.conversions ?? 0),
      0,
    );
    const figure = goalFigure(objective('leads'), [google]);
    expect(figure.amounts[0]?.value).toBe(expected);
    expect(figure.amounts[0]?.value).toBe(2);
  });

  it('leaves Google out of a goal it does not report, and says so when it is all there is', () => {
    expect(goalFigure(objective('conversations'), [mxn, google]).amounts[0]?.value).toBe(41);
    const googleOnly = goalFigure(objective('conversations'), [google]);
    expect(googleOnly.amounts).toEqual([]);
    expect(googleOnly.unreported).toBe(true);
  });

  it('draws the series day by day, in date order', () => {
    expect(goalFigure(objective('spend'), [mxn]).amounts[0]?.series).toEqual([1500.25, 1620.25]);
    expect(goalFigure(objective('spend'), [mxn]).amounts[0]?.seriesDates).toEqual([
      '2026-11-01',
      '2026-11-02',
    ]);
  });
});

describe('goalObjectives', () => {
  it('leads with the saved primary and keeps its saved secondaries', () => {
    const saved = [objective('leads'), objective('conversations', 'secondary')];
    const goals = goalObjectives({
      scope: 'brand',
      rows: [savedRow(saved)],
      reads: [mxn],
      suggested: [],
    });
    expect(goals.primary.metric).toBe('leads');
    expect(goals.secondaries.map((goal) => goal.metric)).toEqual(['conversations']);
    expect(goals.source).toBe('team');
  });

  it('follows the results when nothing is saved', () => {
    const goals = goalObjectives({
      scope: 'brand',
      rows: [],
      reads: [usd],
      suggested: [objective('purchase_value'), objective('leads', 'secondary')],
    });
    expect(goals.primary.metric).toBe('purchase_value');
    expect(goals.secondaries.map((goal) => goal.metric)).toEqual(['purchases']);
    expect(goals.source).toBe('results');
  });

  it('fills secondaries from the suggestion, never more than three, never the primary twice', () => {
    const goals = goalObjectives({
      scope: 'brand',
      rows: [savedRow([objective('leads')])],
      reads: [mxn],
      suggested: [
        objective('leads'),
        objective('conversations', 'secondary'),
        objective('clicks', 'secondary'),
        objective('impressions', 'secondary'),
        objective('spend', 'secondary'),
      ],
    });
    expect(goals.secondaries.map((goal) => goal.metric)).toEqual([
      'conversations',
      'clicks',
      'impressions',
    ]);
  });
});

describe('goalTileView', () => {
  const base = {
    accounts: [MXN_ACCOUNT],
    window: MTD_WINDOW,
    rows: [savedRow([objective('leads')])],
    suggested: [],
    targets: { status: 'unavailable' } as const,
    active: null,
    periodLoad: { status: 'idle' } as const,
    language: 'en' as const,
  };
  const ready = (reads: GoalAccountRead[]): GoalLoad => ({ status: 'ready', reads, failures: [] });

  it('is missing, with a sentence, on the 1st of the month', () => {
    const view = goalTileView({ ...base, window: null, load: { status: 'idle' } });
    expect(view).toEqual({
      state: 'missing',
      reason: 'month-start',
      sentence:
        'The month started today, so there is no complete day to count yet. The first figure lands tomorrow.',
    });
  });

  it('is missing when there is no ad account to measure', () => {
    const view = goalTileView({ ...base, accounts: [], load: { status: 'idle' } });
    expect(view.state).toBe('missing');
    expect(view.state === 'missing' && view.reason).toBe('no-account');
  });

  it('is ready on the primary month-to-date figure', () => {
    const view = goalTileView({ ...base, load: ready([mxn]) });
    expect(view.state).toBe('ready');
    if (view.state !== 'ready') return;
    expect(view.headline).toMatchObject({ currency: null, value: 14 });
    expect(view.others).toEqual([]);
  });

  it('puts a money headline on the lead currency and keeps the other one apart', () => {
    const view = goalTileView({
      ...base,
      accounts: [MXN_ACCOUNT, USD_ACCOUNT],
      rows: [savedRow([objective('purchase_value')])],
      load: ready([mxn, usd]),
    });
    if (view.state !== 'ready') throw new Error(`expected ready, got ${view.state}`);
    expect(view.headline).toMatchObject({ currency: 'MXN', value: 5400 });
    expect(view.others.map(({ currency, value }) => [currency, value])).toEqual([['USD', 300]]);
  });

  it('is missing when the read answered but no account counts the goal', () => {
    const view = goalTileView({
      ...base,
      accounts: [GOOGLE_ACCOUNT],
      rows: [savedRow([objective('conversations')])],
      load: ready([google]),
    });
    expect(view).toMatchObject({ state: 'missing', reason: 'not-counted' });
    expect(view.state === 'missing' && view.sentence).toBe(
      'Google Ads doesn’t count conversations, so this goal has no figure for these ad accounts.',
    );
  });

  // 2026-12-30: a Spanish brand's goal tile spoke English.
  it('says why a goal has no figure in the brand language', () => {
    const es = { ...base, language: 'es' as const };
    expect(goalTileView({ ...es, window: null, load: { status: 'idle' } })).toMatchObject({
      sentence:
        'El mes empezó hoy, así que todavía no hay un día completo que contar. La primera cifra llega mañana.',
    });
    const noAccount = goalTileView({ ...es, accounts: [], load: { status: 'idle' } });
    expect(noAccount.state === 'missing' && noAccount.sentence).toBe(
      'No hay ninguna cuenta publicitaria conectada, así que todavía no hay nada que medir. Conecta Meta o Google Ads en Configuración → Integraciones.',
    );
    // A built-in goal is named in the brand language; a goal the team renamed keeps its words.
    const builtIn = {
      ...objective('conversations'),
      label: HOME_OBJECTIVE_METRICS.conversations.label,
    };
    const unreported = goalTileView({
      ...es,
      accounts: [GOOGLE_ACCOUNT],
      rows: [savedRow([builtIn])],
      load: ready([google]),
    });
    expect(unreported.state === 'missing' && unreported.sentence).toBe(
      'Google Ads no cuenta conversaciones iniciadas, así que esta meta no tiene cifra para estas cuentas publicitarias.',
    );
    const renamed = goalTileView({
      ...es,
      accounts: [GOOGLE_ACCOUNT],
      rows: [savedRow([{ ...builtIn, label: 'Citas' }])],
      load: ready([google]),
    });
    expect(renamed.state === 'missing' && renamed.sentence).toBe(
      'Google Ads no cuenta citas, así que esta meta no tiene cifra para estas cuentas publicitarias.',
    );
  });

  it('is an error when no account answered, and counts the ones that did not', () => {
    const failures = [{ account: MXN_ACCOUNT, error: new Error('down') }];
    expect(goalTileView({ ...base, load: { status: 'error', failures } }).state).toBe('error');
    const partial = goalTileView({
      ...base,
      accounts: [MXN_ACCOUNT, USD_ACCOUNT],
      load: { status: 'ready', reads: [usd], failures },
    });
    expect(partial.state === 'ready' && partial.unanswered).toBe(1);
  });

  it('is loading only while the read is on its way', () => {
    expect(goalTileView({ ...base, load: { status: 'loading' } }).state).toBe('loading');
  });

  it('stays loading until the targets are in, so a figure never swaps window', () => {
    expect(
      goalTileView({ ...base, targets: { status: 'loading' }, load: ready([mxn]) }).state,
    ).toBe('loading');
  });

  describe('with the targets', () => {
    const weekly = goalTarget();
    const active = { target: weekly, period: goalTargetPeriod(weekly, MTD_NOW, 'UTC') };
    const targets = { status: 'ready', targets: [weekly] } as const;
    const weekRead: GoalAccountRead = { account: MXN_ACCOUNT, overview: MXN_WEEK_OVERVIEW };

    it('says the targets are not here yet when the route is not deployed', () => {
      const view = goalTileView({ ...base, load: ready([mxn]) });
      expect(view.state === 'ready' && view.target).toEqual({ kind: 'unavailable' });
    });

    it('says nothing is set when the route answers with no target for the goal', () => {
      const view = goalTileView({
        ...base,
        targets: { status: 'ready', targets: [] },
        load: ready([mxn]),
      });
      expect(view.state === 'ready' && view.target).toEqual({ kind: 'none' });
    });

    it('reads the figure over the target’s period, and keeps the secondaries on the month', () => {
      const view = goalTileView({
        ...base,
        rows: [savedRow([objective('leads'), objective('conversations', 'secondary')])],
        targets,
        active,
        load: ready([mxn]),
        periodLoad: ready([weekRead]),
      });
      if (view.state !== 'ready') throw new Error(`expected ready, got ${view.state}`);
      expect(view.headline.value).toBe(8);
      expect(view.figureWindow).toEqual({ since: '2026-11-02', until: '2026-11-02' });
      expect(view.target).toMatchObject({ kind: 'compared', actual: 8, expectedToDate: 10 });
      expect(view.secondaries[0]?.amounts[0]?.value).toBe(41);
    });

    it('waits for the period read, never showing the month’s figure against the target', () => {
      const view = goalTileView({
        ...base,
        targets,
        active,
        load: ready([mxn]),
        periodLoad: { status: 'loading' },
      });
      expect(view.state).toBe('loading');
    });

    it('is an error when the period read fails', () => {
      const view = goalTileView({
        ...base,
        targets,
        active,
        load: ready([mxn]),
        periodLoad: { status: 'error', failures: [] },
      });
      expect(view.state).toBe('error');
    });

    it('uses the month read itself for a month target, reading nothing twice', () => {
      const monthly = goalTarget({ period: 'month', target: 300 });
      const view = goalTileView({
        ...base,
        targets: { status: 'ready', targets: [monthly] },
        active: { target: monthly, period: goalTargetPeriod(monthly, MTD_NOW, 'UTC') },
        load: ready([mxn]),
      });
      if (view.state !== 'ready') throw new Error(`expected ready, got ${view.state}`);
      expect(view.target).toMatchObject({ kind: 'compared', actual: 14, expectedToDate: 20 });
    });

    it('moves the headline to the target’s currency when the brand has it', () => {
      const usdTarget = goalTarget({
        objectiveId: 'purchase_value',
        metric: 'purchase_value',
        period: 'month',
        target: 600,
        currency: 'USD',
      });
      const view = goalTileView({
        ...base,
        accounts: [MXN_ACCOUNT, USD_ACCOUNT],
        rows: [savedRow([objective('purchase_value')])],
        targets: { status: 'ready', targets: [usdTarget] },
        active: { target: usdTarget, period: goalTargetPeriod(usdTarget, MTD_NOW, 'UTC') },
        load: ready([mxn, usd]),
      });
      if (view.state !== 'ready') throw new Error(`expected ready, got ${view.state}`);
      expect(view.headline).toMatchObject({ currency: 'USD', value: 300 });
      expect(view.others.map(({ currency }) => currency)).toEqual(['MXN']);
    });

    it('shows the month’s figure while a target’s period has no complete day', () => {
      const later = goalTarget({
        period: 'custom',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      });
      const view = goalTileView({
        ...base,
        targets: { status: 'ready', targets: [later] },
        active: { target: later, period: goalTargetPeriod(later, MTD_NOW, 'UTC') },
        load: ready([mxn]),
      });
      if (view.state !== 'ready') throw new Error(`expected ready, got ${view.state}`);
      expect(view.headline.value).toBe(14);
      expect(view.target).toMatchObject({ kind: 'not-running' });
      expect(view.figureWindow).toEqual(MTD_WINDOW);
    });

    it('measures a running target on the 1st, when the month has no figure of its own', () => {
      const quarter = goalTarget({ period: 'quarter', target: 900 });
      const first = new Date('2026-11-01T15:00:00Z');
      const view = goalTileView({
        ...base,
        window: null,
        targets: { status: 'ready', targets: [quarter] },
        active: { target: quarter, period: goalTargetPeriod(quarter, first, 'UTC') },
        load: { status: 'idle' },
        periodLoad: ready([mxn]),
      });
      expect(view.state).toBe('ready');
    });
  });

  describe('goalActiveTarget', () => {
    const weekly = goalTarget();
    const input = {
      targets: { status: 'ready', targets: [weekly] } as const,
      load: ready([mxn]),
      rows: base.rows,
      suggested: [],
      now: MTD_NOW,
    };

    it('finds the primary goal’s target once the month’s read has settled', () => {
      expect(goalActiveTarget(input)?.target).toBe(weekly);
    });

    it('waits for the read and for the targets', () => {
      expect(goalActiveTarget({ ...input, load: { status: 'loading' } })).toBeNull();
      expect(goalActiveTarget({ ...input, targets: { status: 'loading' } })).toBeNull();
    });

    it('still finds it on the 1st, when the month has nothing to read', () => {
      expect(goalActiveTarget({ ...input, load: { status: 'idle' } })?.target).toBe(weekly);
    });
  });
});

describe('boardGoalMetric — the goal the board tells the Backend reads', () => {
  const account: HomeAdAccount = {
    id: 'act_1',
    name: 'One',
    platform: 'meta',
    currency: 'MXN',
  } as HomeAdAccount;
  const window = { since: '2026-11-01', until: '2026-11-03' };
  const overview = (over: Record<string, number>) =>
    ({ metrics: over, currency: 'MXN', trends: [] }) as unknown as HomeAccountOverview;

  it('a saved goal needs no result read: the Backend holds it too', () => {
    const answer = boardGoalMetric({
      rows: [
        {
          brand_id: 'b',
          scope: 'brand',
          source: 'user',
          objectives: [{ id: 'tours', label: 'Tours', metric: 'purchases', role: 'primary' }],
        },
      ],
      accounts: [account],
      window,
      load: { status: 'loading' },
      suggested: [],
    });
    expect(answer).toEqual({ settled: true, metric: undefined });
  });

  it('waits for the month’s read rather than ask with no goal', () => {
    expect(
      boardGoalMetric({
        rows: [],
        accounts: [account],
        window,
        load: { status: 'loading' },
        suggested: [],
      }),
    ).toEqual({ settled: false, metric: undefined });
  });

  it('names what the Goal tile names', () => {
    const load: GoalLoad = {
      status: 'ready',
      reads: [{ account, overview: overview({ spend: 100, leads: 40 }) }],
      failures: [],
    };
    const answer = boardGoalMetric({ rows: [], accounts: [account], window, load, suggested: [] });
    const { primary } = goalObjectives({
      scope: 'brand',
      rows: [],
      reads: load.status === 'ready' ? load.reads : [],
      suggested: [],
    });
    expect(answer).toEqual({ settled: true, metric: primary.metric });
    expect(answer.metric).toBe('leads');
  });

  it('a month that could not be read, or has no complete day, names no goal', () => {
    const base = { rows: [], accounts: [account], suggested: [] };
    expect(boardGoalMetric({ ...base, window, load: { status: 'error', failures: [] } })).toEqual({
      settled: true,
      metric: undefined,
    });
    expect(boardGoalMetric({ ...base, window: null, load: { status: 'idle' } })).toEqual({
      settled: true,
      metric: undefined,
    });
  });

  it('no ad account has nothing to read', () => {
    expect(
      boardGoalMetric({
        rows: [],
        accounts: [],
        window,
        load: { status: 'idle' },
        suggested: [],
      }),
    ).toEqual({ settled: true, metric: undefined });
  });
});
