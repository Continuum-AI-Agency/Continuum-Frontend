import { afterEach, describe, expect, it } from 'bun:test';
import type { DesignSystemSnapshot } from '@continuum/contracts';
import { cleanup, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import settingsEn from '../../../../messages/settings/en.json';
import settingsEs from '../../../../messages/settings/es.json';
import { ConflictBar, RigorControl } from './DesignSystemSection';

afterEach(cleanup);

// Brand Intelligence in Spanish showed the rigor tiers as «Lock», «Guide», «Explore» and a
// conflict's section as «Palette»: fixed English labels beside translated copy.
const snapshot = {
  rigor: {
    tier: 'guided',
    override: null,
    evidence: { tokenCount: 86, hasAdherenceConfig: false, imperativeRuleCount: 2 },
  },
  conflicts: [
    {
      section: 'palette',
      field: 'primary',
      detail: 'Two files disagree.',
      acknowledgedAt: null,
    },
  ],
} as unknown as DesignSystemSnapshot;

function draw(locale: 'es' | 'en', node: React.ReactNode) {
  const messages =
    locale === 'es'
      ? { common: commonEs, settings: settingsEs }
      : { common: commonEn, settings: settingsEn };
  return render(
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
      {node}
    </NextIntlClientProvider>,
  );
}

describe('Brand Intelligence design system labels', () => {
  it('es: names the rigor tiers «Bloquear», «Guiar», «Explorar»', () => {
    draw('es', <RigorControl brandId="b" snapshot={snapshot} onChanged={async () => {}} />);
    for (const label of ['Bloquear', 'Guiar', 'Explorar'])
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lock' })).toBeNull();
  });

  it('en: keeps «Lock», «Guide», «Explore»', () => {
    draw('en', <RigorControl brandId="b" snapshot={snapshot} onChanged={async () => {}} />);
    for (const label of ['Lock', 'Guide', 'Explore'])
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
  });

  it("es: names a conflict's section in Spanish", () => {
    const view = draw(
      'es',
      <ConflictBar brandId="b" snapshot={snapshot} onResolved={async () => {}} />,
    );
    expect(view.container.textContent).toContain('Paleta · primary');
    expect(view.container.textContent).not.toContain('Palette');
  });
});
