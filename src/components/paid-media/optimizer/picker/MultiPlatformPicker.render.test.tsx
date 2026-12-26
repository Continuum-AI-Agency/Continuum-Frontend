import { afterEach, describe, expect, it } from 'bun:test';
import type { AdAccount } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import commonEs from '../../../../../messages/common/es.json';
import commonPt from '../../../../../messages/common/pt-BR.json';
import scaleEs from '../../../../../messages/scale/es.json';
import scalePt from '../../../../../messages/scale/pt-BR.json';
import agenciademo from '../sections/platforms/__fixtures__/google-agenciademo-paid-media-metrics.json';
import { MultiPlatformPickerView } from './MultiPlatformPicker';
import {
  buildGooglePickerGroup,
  googleCampaignEligibility,
  platformCurrencyRefusal,
} from './platformPickerModel';
import { type GoogleInventory, parseGoogleInventory } from './useGooglePickerInventory';

afterEach(cleanup);

const AGENCIADEMO: AdAccount = {
  platform: 'google_ads',
  account_id: '7000001002',
  name: 'Agencia Demo',
  status: 'ENABLED',
  currency: 'MXN',
};

const AD_GROUPS = {
  rows: [
    {
      id: 'ag-1',
      name: 'EKATAR · Marca',
      hierarchy: { campaign: { id: '20775796216' } },
      metrics: { spend: 20000 },
    },
    {
      id: 'ag-2',
      name: 'EKATAR · Genéricas',
      hierarchy: { campaign: { id: '20775796216' } },
      metrics: { spend: 16000 },
    },
    { id: 'ag-orphan', name: 'No campaign', metrics: { spend: 1 } },
  ],
};

/** The recorded Agencia Demo campaigns (SEARCH + DISPLAY, real), plus the three types the
 *  recording's 7 top-spend rows do not reach: Smart, Video and Performance Max. */
function agenciaDemoInventory(): GoogleInventory {
  const campaigns = {
    rows: [
      ...agenciademo.top_campaigns.rows,
      {
        id: '18572377820',
        name: 'Gimnasio Familiar Premium',
        labels: { channel_type: 'SMART' },
        metrics: { spend: 48.4 },
      },
      {
        id: '22357506361',
        name: 'Video | Agencia Demo | 2025',
        labels: { channel_type: 'VIDEO' },
        metrics: { spend: 0 },
      },
      {
        id: 'pmax-1',
        name: 'PMax · Sedes',
        labels: { channel_type: 'PERFORMANCE_MAX' },
        metrics: { spend: 900 },
      },
    ],
  };
  const inventory = parseGoogleInventory(AGENCIADEMO, campaigns, AD_GROUPS);
  if (!inventory) throw new Error('fixture did not parse');
  return inventory;
}

function renderPicker(
  google: Parameters<typeof MultiPlatformPickerView>[0]['google'],
  portfolioCurrency: string | null = 'MXN',
) {
  return render(
    <MultiPlatformPickerView
      google={google}
      metaAccount="act_700000000001009"
      portfolioCurrency={portfolioCurrency}
    >
      <div data-testid="meta-tree">Meta campaigns and ad sets</div>
    </MultiPlatformPickerView>,
  );
}

describe('MultiPlatformPickerView', () => {
  it('leaves a Meta-only brand exactly as today: the Meta tree alone, no headers', () => {
    const { container } = renderPicker({ status: 'none' });
    expect(screen.getByTestId('meta-tree')).toBeDefined();
    expect(screen.queryByTestId('picker-platform-header')).toBeNull();
    expect(container.children).toHaveLength(1);
  });

  it('groups Platform → Campaign → Ad group with each platform’s mark and colour', () => {
    renderPicker({ status: 'ready', inventory: agenciaDemoInventory() });
    const headers = screen.getAllByTestId('picker-platform-header');
    expect(headers.map((header) => header.dataset.platform)).toEqual(['meta', 'google_ads']);
    expect(headers[0]?.className).toContain('border-platform-meta');
    expect(headers[1]?.className).toContain('border-platform-google');
    expect(headers[1]?.textContent).toContain('Google');
    expect(headers[1]?.textContent).toContain('Agencia Demo');
    expect(headers[1]?.querySelector('svg')).not.toBeNull();

    const ekatar = screen
      .getAllByTestId('picker-google-campaign')
      .find((row) => row.textContent?.includes('AGENCIA DEMO-EKATAR'));
    expect(ekatar?.dataset.eligible).toBe('true');
    expect(ekatar?.textContent).toContain('Search');
    expect(ekatar?.textContent).toContain('ad group: EKATAR · Marca');
    expect(ekatar?.textContent).toContain('ad group: EKATAR · Genéricas');
  });

  it('shows Smart, Display and Video campaigns disabled with their reason, eligible ones first', () => {
    renderPicker({ status: 'ready', inventory: agenciaDemoInventory() });
    const rows = screen.getAllByTestId('picker-google-campaign');
    const eligible = rows.filter((row) => row.dataset.eligible === 'true');
    expect(eligible.map((row) => row.textContent?.split('Search')[0])).toContain('AGENCIA DEMO-EKATAR');
    const firstDisabled = rows.findIndex((row) => row.dataset.eligible === 'false');
    expect(rows.slice(firstDisabled).every((row) => row.dataset.eligible === 'false')).toBe(true);

    const reasonOf = (name: string) => {
      const row = rows.find((element) => element.textContent?.includes(name));
      expect(row?.getAttribute('aria-disabled')).toBe('true');
      return row ? within(row).getByTestId('picker-disabled-reason').textContent : null;
    };
    expect(reasonOf('Gimnasio Familiar Premium')).toContain('Smart campaigns are outside');
    expect(reasonOf('Remarketing Gourmetería')).toContain('Display campaigns are outside');
    expect(reasonOf('Video | Agencia Demo | 2025')).toBe(
      'Google does not let the API pause or change budgets on Video campaigns. Change it in Google Ads.',
    );
  });

  it('names a Performance Max campaign’s asset groups', () => {
    renderPicker({ status: 'ready', inventory: agenciaDemoInventory() });
    const pmax = screen
      .getAllByTestId('picker-google-campaign')
      .find((row) => row.textContent?.includes('PMax · Sedes'));
    expect(pmax?.dataset.eligible).toBe('true');
    expect(pmax?.textContent).toContain('Performance Max');
    expect(pmax?.textContent).toContain('Asset groups move with the campaign budget.');
  });

  it('refuses a Google account in another currency, with the reason (decisiones 21)', () => {
    const inventory = { ...agenciaDemoInventory(), account: { ...AGENCIADEMO, currency: 'USD' } };
    renderPicker({ status: 'ready', inventory });
    expect(screen.getByTestId('picker-currency-refusal').textContent).toBe(
      "This Google account bills in USD and the portfolio in MXN. Mixed currencies aren't supported yet.",
    );
    expect(screen.queryAllByTestId('picker-google-campaign')).toHaveLength(0);
  });

  it('refuses Google while the portfolio’s own currency is unknown (escenario 15)', () => {
    renderPicker({ status: 'ready', inventory: agenciaDemoInventory() }, null);
    expect(screen.getByTestId('picker-currency-refusal').textContent).toBe(
      "This portfolio's currency isn't confirmed, so Google can't be added to it yet.",
    );
  });

  it('says a failed Google read, and keeps the Meta tree', () => {
    renderPicker({ status: 'error', message: 'No Google login' });
    expect(screen.getByTestId('picker-google-error').textContent).toContain('No Google login');
    expect(screen.getByTestId('meta-tree')).toBeDefined();
  });
});

describe('platformPickerModel', () => {
  it('classifies every Google channel type', () => {
    expect(googleCampaignEligibility('SEARCH')).toMatchObject({
      eligible: true,
      childKind: 'ad_group',
    });
    expect(googleCampaignEligibility('PERFORMANCE_MAX')).toMatchObject({
      eligible: true,
      childKind: 'asset_group',
    });
    expect(googleCampaignEligibility('DEMAND_GEN')).toMatchObject({ eligible: true });
    // Decision 14: Search, Performance Max and Demand Gen only — the types the engine admits.
    for (const type of ['SHOPPING', 'DISCOVERY', 'SMART', 'DISPLAY', 'VIDEO', 'LOCAL', null]) {
      expect(googleCampaignEligibility(type).eligible).toBe(false);
    }
    expect(googleCampaignEligibility('SHOPPING')).toMatchObject({
      typeLabel: 'Shopping',
      reason: 'Shopping campaigns are outside this version.',
    });
    expect(googleCampaignEligibility('LOCAL').typeLabel).toBe('Local');
  });

  it('accepts a platform in the portfolio’s currency, case-insensitively', () => {
    expect(platformCurrencyRefusal('google_ads', 'MXN', 'mxn')).toBeNull();
    expect(platformCurrencyRefusal('tiktok_ads', 'MXN', 'USD')).toBe(
      "This TikTok account bills in USD and the portfolio in MXN. Mixed currencies aren't supported yet.",
    );
    expect(platformCurrencyRefusal('google_ads', 'MXN', null)).toContain(
      "doesn't report its currency",
    );
  });

  it('drops ad groups without a campaign, and builds the real recording into one group', () => {
    const inventory = agenciaDemoInventory();
    expect(inventory.adGroups.map((group) => group.id)).toEqual(['ag-1', 'ag-2']);
    const group = buildGooglePickerGroup({
      account: AGENCIADEMO,
      portfolioCurrency: 'MXN',
      campaigns: inventory.campaigns,
      adGroups: inventory.adGroups,
    });
    expect(group.refusal).toBeNull();
    expect(group.campaigns).toHaveLength(agenciademo.top_campaigns.rows.length + 3);
    expect(group.campaigns[0]?.name).toBe('AGENCIA DEMO-EKATAR');
  });

  it("takes the account's currency from the ranking answer when the account row has none", () => {
    const bare = { ...AGENCIADEMO, currency: null };
    const inventory = parseGoogleInventory(
      bare,
      { ...agenciademo.top_campaigns, currency: 'mxn' },
      AD_GROUPS,
    );
    expect(inventory?.account.currency).toBe('MXN');
    const group = buildGooglePickerGroup({
      account: inventory?.account ?? bare,
      portfolioCurrency: 'MXN',
      campaigns: inventory?.campaigns ?? [],
      adGroups: inventory?.adGroups ?? [],
    });
    expect(group.refusal).toBeNull();
    expect(
      parseGoogleInventory(bare, agenciademo.top_campaigns, AD_GROUPS)?.account.currency,
    ).toBeNull();
  });

  it('refuses to parse a ranking answer it does not know', () => {
    expect(parseGoogleInventory(AGENCIADEMO, { rows: 'x' }, AD_GROUPS)).toBeNull();
  });
});

describe('the Google group in Manage: what the portfolio holds, saved on its own', () => {
  const member = (entityId: string, name: string, channelType: string) => ({
    platform: 'google_ads',
    accountId: '7000001002',
    entityId,
    level: 'campaign',
    name,
    channelType,
  });
  type Change = { accountId: string; add: { id: string; name: string }[]; remove: string[] };

  function renderEditable(
    held: ReturnType<typeof member>[],
    save: (change: Change) => Promise<unknown>,
  ) {
    return render(
      <MultiPlatformPickerView
        google={{ status: 'ready', inventory: agenciaDemoInventory() }}
        members={{ status: 'ready', members: held }}
        metaAccount="act_700000000001009"
        portfolioCurrency="MXN"
        save={save}
      >
        <div data-testid="meta-tree">Meta campaigns and ad sets</div>
      </MultiPlatformPickerView>,
    );
  }
  const row = (name: string) =>
    screen.getAllByTestId('picker-google-campaign').find((el) => el.textContent?.includes(name));
  const box = (name: string) => row(name)?.querySelector('[data-slot="checkbox"]');

  it('ticks the held campaigns first, and shows a held one the spend ranking does not list', () => {
    renderEditable(
      [
        member('20775796216', 'AGENCIA DEMO-EKATAR', 'SEARCH'),
        member('999', 'Paused · Pasarela', 'SEARCH'),
      ],
      async () => undefined,
    );
    const rows = screen.getAllByTestId('picker-google-campaign');
    expect(rows.slice(0, 2).map((el) => el.dataset.held)).toEqual(['true', 'true']);
    expect(box('Paused · Pasarela')?.getAttribute('aria-checked')).toBe('true');
    expect(box('AGENCIA DEMO-EKATAR')?.getAttribute('aria-checked')).toBe('true');
    expect(box('PMax · Sedes')?.getAttribute('aria-checked')).toBe('false');
    expect(box('Video | Agencia Demo | 2025')?.hasAttribute('data-disabled')).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Save Google campaigns' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('saves what changed: the newly ticked to add, the unticked to remove', async () => {
    const saved: Change[] = [];
    renderEditable([member('20775796216', 'AGENCIA DEMO-EKATAR', 'SEARCH')], async (change) => {
      saved.push(change);
    });
    fireEvent.click(screen.getByText('PMax · Sedes'));
    fireEvent.click(screen.getByText('AGENCIA DEMO-EKATAR'));
    expect(screen.getByText('+1 to add · −1 to remove')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save Google campaigns' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual({
      accountId: '7000001002',
      add: [{ id: 'pmax-1', name: 'PMax · Sedes' }],
      remove: ['20775796216'],
    });
  });

  it('keeps a campaign it let go on the list, unticked, so it can be taken back', () => {
    const held = [member('999', 'Paused · Pasarela', 'SEARCH')];
    const view = (members: ReturnType<typeof member>[]) => (
      <MultiPlatformPickerView
        google={{ status: 'ready', inventory: agenciaDemoInventory() }}
        members={{ status: 'ready', members }}
        metaAccount="act_700000000001009"
        portfolioCurrency="MXN"
        save={async () => undefined}
      >
        <div />
      </MultiPlatformPickerView>
    );
    const { rerender } = render(view(held));
    expect(box('Paused · Pasarela')?.getAttribute('aria-checked')).toBe('true');
    rerender(view([]));
    expect(row('Paused · Pasarela')?.dataset.held).toBe('false');
    expect(box('Paused · Pasarela')?.getAttribute('aria-checked')).toBe('false');
  });

  it("shows the database's refusal when a save is refused", async () => {
    renderEditable([], async () => {
      throw new Error('optimizer: google_ads campaign pmax-1 is already in portfolio 5aaf5931');
    });
    fireEvent.click(screen.getByText('PMax · Sedes'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Google campaigns' }));
    expect((await screen.findByRole('alert')).textContent).toContain('is already in portfolio');
  });

  it('is a list only, and says why, until the members read answers', () => {
    render(
      <MultiPlatformPickerView
        google={{ status: 'ready', inventory: agenciaDemoInventory() }}
        members={{ status: 'unavailable' }}
        metaAccount="act_700000000001009"
        portfolioCurrency="MXN"
        save={async () => undefined}
      >
        <div />
      </MultiPlatformPickerView>,
    );
    expect(screen.getByText(/can't be read yet/)).toBeTruthy();
    expect(
      document.querySelector('[data-testid="picker-google-campaign"] [data-slot="checkbox"]'),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save Google campaigns' })).toBeNull();
  });
});

for (const locale of ['pt-BR', 'es'] as const) {
  it(`renders localized picker labels in ${locale} while preserving campaign names and identity`, () => {
    const { container } = render(
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={{
          scale: locale === 'pt-BR' ? scalePt : scaleEs,
          common: locale === 'pt-BR' ? commonPt : commonEs,
        }}
      >
        <MultiPlatformPickerView
          google={{ status: 'ready', inventory: agenciaDemoInventory() }}
          portfolioCurrency="MXN"
          metaAccount="Authored account"
        >
          <div>Authored Meta tree</div>
        </MultiPlatformPickerView>
      </NextIntlClientProvider>,
    );
    expect(container.textContent).toContain(
      locale === 'pt-BR' ? 'grupo de anúncios' : 'grupo de anuncios',
    );
    expect(container.textContent).toContain('EKATAR · Marca');
    expect(container.textContent).toContain('AGENCIA DEMO-EKATAR');
    expect(container.textContent).toContain(
      locale === 'pt-BR' ? 'O Google não permite' : 'Google no permite',
    );
    expect(container.querySelector('[data-child-kind="ad_group"]')).not.toBeNull();
  });
}
