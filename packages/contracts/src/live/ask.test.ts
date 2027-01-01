// The agent's context line for what the person pointed at used to carry the raw value, with every
// decimal the read had and the unit code after it, where the module drew it rounded and with its
// currency symbol. Invented figures: the Frontend repo is public.

import { describe, expect, it } from 'bun:test';
import { describeLiveSelection, type LiveSelection } from './ask';
import { formatFigureValue, formatLiveSelectionValue, LIVE_FORMAT_FUNCTIONS } from './format';

const selection = (elements: LiveSelection['elements']): LiveSelection => ({
  brandId: '00000000-0000-4000-8000-000000000001',
  moduleId: 'm1',
  type: 'performance-channels',
  title: 'Plataformas',
  params: {},
  elements,
  surface: 'web',
});

describe('describeLiveSelection', () => {
  it('spells a value the way the module drew it, not as the raw number', () => {
    const line = describeLiveSelection(
      selection([
        { kind: 'card', label: 'Leads', value: 123.4567, unit: 'count' },
        { kind: 'card', label: 'Cost per lead', value: 456.789, unit: 'MXN' },
      ]),
      'es',
    );
    expect(line).toBe('Sobre "Plataformas": Leads = 123.5; Cost per lead = $457 MXN');
  });

  it('reads the Claude card units ("%", "x") and a currency code in English too', () => {
    const line = describeLiveSelection(
      selection([
        { kind: 'bar', label: 'Meta', metric: 'Spend', value: 10, unit: 'USD' },
        { kind: 'card', label: 'CTR', value: 1.234, unit: '%' },
        { kind: 'card', label: 'ROAS', value: 3.456, unit: 'x' },
      ]),
      'en',
    );
    expect(line).toBe('About "Plataformas": Meta · Spend = $10.00 USD; CTR = 1.2%; ROAS = 3.46×');
  });

  it('keeps an element with no value as its label alone', () => {
    expect(describeLiveSelection(selection([{ kind: 'row', label: 'Ad A' }]), 'es')).toBe(
      'Sobre "Plataformas": Ad A',
    );
  });
});

describe('formatLiveSelectionValue', () => {
  it('spells each unit a surface sends as formatFigureValue draws it', () => {
    expect(formatLiveSelectionValue(123.4567, 'count', 'es')).toBe(
      formatFigureValue(123.4567, 'count', null, 'es'),
    );
    expect(formatLiveSelectionValue(0.123, 'ratio', 'es')).toBe('12.3%');
    expect(formatLiveSelectionValue(90, 'seconds', 'en')).toBe(
      formatFigureValue(90, 'seconds', null, 'en'),
    );
    expect(formatLiveSelectionValue(12.5, 'visits', 'es')).toBe('12.5 visits');
    expect(formatLiveSelectionValue(7, undefined, 'es')).toBe('7');
  });

  it('ships with the formatters the Claude card carries as source', () => {
    expect(LIVE_FORMAT_FUNCTIONS).toContain(formatLiveSelectionValue);
  });
});
