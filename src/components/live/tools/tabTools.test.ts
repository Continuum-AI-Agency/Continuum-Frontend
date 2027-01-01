// What the «Herramientas» group of each default Live tab's index lists, gated like the left menu.

import { describe, expect, it } from 'bun:test';
import es from '../../../../messages/navigation/es.json';
import { buildIndexTools } from './tabTools';

const messages = es as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) => {
  const text = messages[key] ?? `MISSING:${key}`;
  if (key === 'navTrailReady') return `${values?.count} listos`;
  return text;
};
const OPEN = { locked: [], automations: true, hasLive: true } as const;

describe('buildIndexTools', () => {
  it('lists each default tab’s tools in the SPEC order, with their one line', () => {
    expect(buildIndexTools({ tab: 'paid', t, access: OPEN })).toMatchObject([
      { id: 'optimizer', label: 'Optimizador', line: 'Ajustes de presupuesto por portafolio' },
      { id: 'reports', label: 'Reportes', line: 'Reportes de pagos' },
      { id: 'adWatches', label: 'Monitoreo de anuncios', line: 'Alertas sobre tus anuncios' },
    ]);
    expect(buildIndexTools({ tab: 'now', t, access: OPEN }).map((tool) => tool.id)).toEqual([
      'goals',
      'reports',
      'competition',
      'listening',
    ]);
    expect(buildIndexTools({ tab: 'organic', t, access: OPEN }).map((tool) => tool.id)).toEqual([
      'calendar',
      'organicAnalytics',
      'commentRules',
      'listening',
    ]);
    expect(buildIndexTools({ tab: 'creative', t, access: OPEN }).map((tool) => tool.id)).toEqual([
      'canvas',
      'forge',
      'library',
      'competition',
      'models3d',
    ]);
    expect(buildIndexTools({ tab: 'execute', t, access: OPEN }).map((tool) => tool.id)).toEqual([
      'optimizer',
      'adWatches',
      'commentRules',
      'automations',
    ]);
  });

  it('links each tool to its page; Escucha is an action and Modelos 3D opens the chat for a 3D model', () => {
    const now = buildIndexTools({ tab: 'now', t, access: OPEN });
    expect(now.find((tool) => tool.id === 'goals')?.href).toBe('/goals');
    expect(now.find((tool) => tool.id === 'listening')?.href).toBeNull();
    const creative = buildIndexTools({ tab: 'creative', t, access: OPEN });
    expect(creative.find((tool) => tool.id === 'models3d')?.href).toBe('/chat?new=1&prompt=cad');
  });

  it('hides what the plan lacks, with no lock, and Automatizaciones where it cannot be used', () => {
    const paidLocked = buildIndexTools({
      tab: 'paid',
      t,
      access: { ...OPEN, locked: ['paid_media'] },
    });
    expect(paidLocked.map((tool) => tool.id)).toEqual(['adWatches']);
    const noAutomations = buildIndexTools({
      tab: 'execute',
      t,
      access: { ...OPEN, automations: false },
    });
    expect(noAutomations.map((tool) => tool.id)).not.toContain('automations');
  });

  it('shows Escucha inside Live even when the shell has not heard the brand has Live yet', () => {
    const now = buildIndexTools({ tab: 'now', t, access: { ...OPEN, hasLive: false } });
    expect(now.map((tool) => tool.id)).toContain('listening');
  });

  it('gives Forge the trail «N listos» when renders wait, and no trail otherwise', () => {
    const quiet = buildIndexTools({ tab: 'creative', t, access: OPEN });
    expect(quiet.find((tool) => tool.id === 'forge')).toMatchObject({
      line: 'Videos e imágenes desde plantillas',
      trail: null,
    });
    const ready = buildIndexTools({ tab: 'creative', t, access: OPEN, rendersReady: 3 });
    expect(ready.find((tool) => tool.id === 'forge')).toMatchObject({
      line: 'Videos e imágenes desde plantillas',
      trail: '3 listos',
    });
    expect(ready.filter((tool) => tool.trail !== null).map((tool) => tool.id)).toEqual(['forge']);
  });
});
