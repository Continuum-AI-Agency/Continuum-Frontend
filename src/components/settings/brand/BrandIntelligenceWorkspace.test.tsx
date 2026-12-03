import { describe, expect, test } from 'bun:test';
import type { BrandIntelligenceOverview } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render as renderPlain, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import spanishSettings from '../../../../messages/settings/es.json';
import { BrandIntelligenceWorkspace, scoreBandColor } from './BrandIntelligenceWorkspace';

const overview = {
  refreshedAt: '2026-07-27T12:00:00.000Z',
  enrichment: {
    status: 'ready',
    sections: {
      identity: 'ready',
      competitors: 'missing',
      creative_competition: 'ready',
      answer_visibility: 'ready',
    },
  },
  scorecard: {
    identityReadiness: {
      value: 82,
      band: 'strong',
      label: 'Identity readiness',
      explanation: 'Brand DNA is ready.',
    },
    evidenceCoverage: {
      value: 75,
      band: 'strong',
      label: 'Evidence coverage',
      explanation: 'Three sections are available.',
    },
    competitorCoverage: {
      value: null,
      band: null,
      label: 'Competitor coverage',
      explanation: 'Approve a competitor.',
    },
    observedVisibility: {
      value: null,
      band: null,
      label: 'Observed visibility',
      explanation: 'Simulated only.',
    },
  },
  coverage: [
    { section: 'identity', status: 'available', mode: 'inferred' },
    { section: 'competitors', status: 'missing', mode: 'inferred' },
    { section: 'creative_competition', status: 'available', mode: 'observed' },
    { section: 'answer_visibility', status: 'available', mode: 'simulated' },
  ],
  opportunities: [],
  competitors: [],
  answerVisibility: {
    methodology: {
      limitations: ['Simulated answers are not observed engine responses.'],
    },
  },
  sourceVersions: { brandBook: '2026-07-27T12:00:00.000Z' },
} as unknown as BrandIntelligenceOverview;

describe('BrandIntelligenceWorkspace', () => {
  test('renders explainable scores and keeps simulated visibility unmeasured', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <BrandIntelligenceWorkspace
          brandId="6db1f6b3-e2ed-47e3-a5a8-0a76c93ddfe6"
          brandName="Acme"
          brandBook={null}
          initialOverview={overview}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Acme')).toBeTruthy();
    expect(screen.getByText('Identity readiness')).toBeTruthy();
    expect(screen.getByText('Observed visibility')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Competition' })).toBeTruthy();
  });
});

describe('BrandIntelligenceWorkspace in Spanish', () => {
  test('reads its scores, sections, statuses and limitations from the catalog, not the English the Backend sent', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false } },
    });
    renderPlain(
      <NextIntlClientProvider locale="es" messages={{ settings: spanishSettings }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <BrandIntelligenceWorkspace
            brandId="6db1f6b3-e2ed-47e3-a5a8-0a76c93ddfe6"
            brandName="Acme"
            brandBook={null}
            initialOverview={overview}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );

    expect(screen.getByText('Preparación de la identidad')).toBeTruthy();
    expect(screen.getByText('3 de 4 secciones de inteligencia tienen evidencia.')).toBeTruthy();
    expect(screen.getAllByText('Competencia creativa').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Simulado').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Listo').length).toBeGreaterThan(0);
    expect(screen.queryByText('Identity readiness')).toBeNull();
    expect(screen.queryByText('Three sections are available.')).toBeNull();
  });
});

// PP-L1V-crawler-small-signatures: the score figure was the dark theme's pale tint in BOTH themes
// — #ffd230 on the light card's #eeecfc is 1.24:1, emerald-400 1.67:1. Light reads the ink of the
// same hue; dark keeps the pale tint it was drawn for.
describe('scoreBandColor', () => {
  test('reads an ink in light and the pale tint in dark, per band', () => {
    expect(scoreBandColor('strong')).toBe('text-emerald-700 dark:text-emerald-400');
    expect(scoreBandColor('developing')).toBe('text-amber-800 dark:text-amber-300');
    expect(scoreBandColor('limited')).toBe('text-rose-700 dark:text-rose-300');
    expect(scoreBandColor(null)).toBe('text-muted-foreground');
  });
});
