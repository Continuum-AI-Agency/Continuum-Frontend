import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup } from '@testing-library/react';
import { Suspense } from 'react';
import { render } from '@/i18n/__tests__/render';
import {
  checkpointBlockV2Schema,
  type LiveModuleBlockV2,
  tolerantCheckpointBlocksV2Schema,
} from '@/lib/jaina/schemas';
import { BlockRenderer } from './BlockRenderer';
import LiveModuleBlock, { liveModuleOf } from './LiveModuleBlock';

afterEach(cleanup);

// Anonymized: no client names, ids or figures.
const RAW = {
  block_id: 'live_module_m1',
  category: 'live_module',
  scope: 'account',
  title: '¿Qué campañas lideran en este KPI?',
  priority: 'secondary',
  module_ref: 'm1',
  live_type: 'paid-top-campaigns',
  archetype: 'ranked_list',
  params: { range: 'last_7d' },
  envelope: {
    status: 'ready',
    asOf: '2026-12-08T12:00:00.000Z',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'top' },
    data: {
      rankedBy: 'Inversión, mayor primero',
      items: [
        {
          key: 'a',
          label: 'Campaña Alfa',
          figure: { label: 'Inversión', value: 120, unit: 'currency', currency: 'MXN' },
        },
        {
          key: 'b',
          label: 'Campaña Beta',
          figure: { label: 'Inversión', value: 80, unit: 'currency', currency: 'MXN' },
        },
      ],
    },
  },
  question: '¿Qué campañas lideran en este KPI?',
  reason: 'La que más invierte responde la pregunta.',
  size: 'M',
  canvas_module_id: null,
  spec: { tool: 'analytics_query', action: 'top', args: { range: 'last_7d' } },
  window_label: 'Últimos 7 días',
  figures: ['1. Campaña Alfa: Inversión: $120 MXN'],
};

const parsed = (overrides: Record<string, unknown> = {}): LiveModuleBlockV2 => {
  const result = checkpointBlockV2Schema.safeParse({ ...RAW, ...overrides });
  if (!result.success || result.data.category !== 'live_module') throw new Error('did not parse');
  return result.data;
};

describe('the live_module block — parse', () => {
  it('parses as a live_module, not as a degraded placeholder', () => {
    const [block] = tolerantCheckpointBlocksV2Schema.parse([RAW]);
    expect(block?.category).toBe('live_module');
  });

  it('degrades a block whose envelope is malformed instead of dropping it', () => {
    const [block] = tolerantCheckpointBlocksV2Schema.parse([
      { ...RAW, envelope: { status: 'odd' } },
    ]);
    expect(block?.category).toBe('narrative');
  });
});

describe('LiveModuleBlock — a Live module beside the answer', () => {
  it('draws the module with its title, its window and its rows', () => {
    render(<LiveModuleBlock block={parsed()} isStreaming={false} />);
    const root = document.querySelector('[data-testid="jaina-live-module"]');
    expect(root?.getAttribute('data-live-type')).toBe('paid-top-campaigns');
    expect(root?.textContent).toContain('¿Qué campañas lideran en este KPI?');
    expect(root?.textContent).toContain('Últimos 7 días');
    expect(root?.textContent).toContain('Campaña Alfa');
    expect(root?.textContent).toContain('Campaña Beta');
  });

  it('opens on its rows when the person asked for a table, and on its chart otherwise', () => {
    render(<LiveModuleBlock block={parsed()} isStreaming={false} />);
    expect(document.querySelector('[data-live-form-view]')?.getAttribute('data-live-form-view')).toBe(
      'chart',
    );
    cleanup();
    render(<LiveModuleBlock block={parsed({ view: 'data' })} isStreaming={false} />);
    const root = document.querySelector('[data-testid="jaina-live-module"]');
    expect(document.querySelector('[data-live-form-view]')).toBeNull();
    expect(root?.textContent).toContain('Campaña Alfa');
    expect(root?.textContent).toContain('Campaña Beta');
  });

  it('links to Live only when the module landed on the canvas', () => {
    render(<LiveModuleBlock block={parsed()} isStreaming={false} />);
    expect(document.querySelector('[data-testid="jaina-live-module-open"]')).toBeNull();
    cleanup();
    const id = '0b7a8f0e-3c1d-4c84-9d65-0f2a54e1a001';
    render(<LiveModuleBlock block={parsed({ canvas_module_id: id })} isStreaming={false} />);
    const link = document.querySelector('[data-testid="jaina-live-module-open"]');
    expect(link?.getAttribute('data-module-id')).toBe(id);
    expect(link?.getAttribute('href')).toContain('/dashboard');
  });

  it('says what a missing module needs instead of drawing figures', () => {
    render(
      <LiveModuleBlock
        block={parsed({
          envelope: {
            status: 'missing',
            reasonCode: 'needs_integration',
            reason: 'Conecta Google Ads para ver esto.',
            source: { surface: 'mcp' },
          },
        })}
        isStreaming={false}
      />,
    );
    const root = document.querySelector('[data-testid="jaina-live-module"]');
    expect(root?.textContent).not.toContain('Campaña Alfa');
  });

  it('is the module the Live renderers read: locked, Jaina’s, with the block’s envelope', () => {
    const module = liveModuleOf(parsed());
    expect(module).toMatchObject({
      type: 'paid-top-campaigns',
      archetype: 'ranked_list',
      origin: 'jaina',
      locked: true,
      envelope: { status: 'ready' },
    });
  });

  it('is registered: the block renderer draws it', async () => {
    render(
      <Suspense fallback={null}>
        <BlockRenderer block={parsed()} isStreaming={false} />
      </Suspense>,
    );
    for (let tries = 0; tries < 50; tries += 1) {
      if (document.querySelector('[data-testid="jaina-live-module"]')) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(document.querySelector('[data-testid="jaina-live-module"]')).not.toBeNull();
  });
});
