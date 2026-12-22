import { describe, expect, it } from 'bun:test';
import { purchaseWordsOf } from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import { messagesWithPurchaseWords } from '@/lib/paid-media/purchaseWords';
import en from '../../../../../../messages/scale/en.json';
import es from '../../../../../../messages/scale/es.json';
import pt from '../../../../../../messages/scale/pt-BR.json';
import { boardText as boardTextIn, type ScaleCopy } from './boardText';
import { AD_STRENGTH_LABEL } from './lenses/google/pmaxModel';
import { QS_COMPONENT_LABEL, RATING_LABEL } from './lenses/google/qualityModel';
import { TERM_BUCKET_LABEL } from './lenses/google/termsModel';
import { flagText } from './lenses/meta/eventsModel';
import { resultWordsIn, vsReferenceText } from './lenses/meta/metaLensModel';
import { goalDistanceLabel } from './marksModel';
import {
  CLIENT_CHECKLIST_REASON,
  FIX_LABEL,
  NOTHING_TO_APPLY_REASON,
  OPEN_PLATFORM_LABEL,
  QUEUED_NOTE,
  READ_FINDING_DISMISS_REASON,
  WAITS_FOR_FIX_REASON,
} from './modules/decisions/decisionControl';
import { DECISION_FILTER_LABEL, DECISION_TIER_LABEL } from './modules/decisions/decisionsModel';
import { LANE_SORT_LABEL, LANE_STATUS_LABEL } from './modules/portfolioLanesModel';
import { BOARD_MODULE_TITLES } from './registry';

const scaleIn = (locale: string, scale: Record<string, string>) =>
  createTranslator({ locale, messages: { scale }, namespace: 'scale' }) as unknown as ScaleCopy;
const COPY: Record<string, ScaleCopy> = {
  en: scaleIn('en', en),
  es: scaleIn('es', es),
  'pt-BR': scaleIn('pt-BR', pt),
};
const boardText = (text: string, locale: string) => boardTextIn(text, COPY[locale] as ScaleCopy);

/** Names and acronyms that read the same in every language. */
const SAME = new Set(['Performance Max']);

const FIXED = [
  ...[
    BOARD_MODULE_TITLES,
    LANE_STATUS_LABEL,
    LANE_SORT_LABEL,
    DECISION_FILTER_LABEL,
    DECISION_TIER_LABEL,
    FIX_LABEL,
    OPEN_PLATFORM_LABEL,
    AD_STRENGTH_LABEL,
    TERM_BUCKET_LABEL,
    QS_COMPONENT_LABEL,
    RATING_LABEL,
  ].flatMap((labels) => Object.values<string>(labels)),
  CLIENT_CHECKLIST_REASON,
  NOTHING_TO_APPLY_REASON,
  QUEUED_NOTE,
  READ_FINDING_DISMISS_REASON,
  WAITS_FOR_FIX_REASON,
].filter((label) => !SAME.has(label));

describe("the board's fixed words", () => {
  it('has every label in Spanish and Portuguese', () => {
    for (const locale of ['es', 'pt-BR']) {
      expect(FIXED.filter((label) => boardText(label, locale) === label)).toEqual([]);
    }
  });

  it('stays in English on an English page', () => {
    expect(FIXED.every((label) => boardText(label, 'en') === label)).toBe(true);
  });

  it('words a distance around its figure', () => {
    expect(boardText(goalDistanceLabel(9, 99), 'es')).toBe('91% por debajo de la meta');
    expect(boardText(goalDistanceLabel(150, 100), 'es')).toBe('50% por encima de la meta');
    const average = { value: 100, kind: 'average', source: null } as const;
    expect(boardText(vsReferenceText(83, average), 'es')).toBe('17% bajo el promedio');
    expect(boardText(vsReferenceText(100, average), 'es')).toBe('En el promedio');
  });

  it('words a window, with what follows it', () => {
    expect(boardText('Last 7 days', 'es')).toBe('Últimos 7 días');
    expect(boardText('Last 7 days · al 10 dic', 'es')).toBe('Últimos 7 días · al 10 dic');
    expect(boardText('Last 30 days · as the conversion card counts them', 'es')).toBe(
      'Últimos 30 días · como los cuenta la tarjeta de conversión',
    );
  });

  it('leaves names and figures alone', () => {
    for (const text of ['BRANCH A // MESSAGES', '$350 MXN', '12%', 'constructor', ''])
      expect(boardText(text, 'es')).toBe(text);
  });
});

describe('a flagged event', () => {
  it("says it in the page's language, under the brand's name for a purchase", () => {
    const spanish = COPY.es as ScaleCopy;
    const lost = { kind: 'lost', count: 3, since: '2026-10-15T12:00:00Z' } as const;
    expect(flagText(lost, null, COPY.en as ScaleCopy)).toBe('Lost its 3 ad sets on Oct 15');
    expect(flagText(lost, null, spanish, 'es')).toBe(
      'Perdió sus 3 conjuntos de anuncios el 15 oct',
    );
    expect(flagText({ kind: 'partial', count: 1 }, null, spanish, 'es')).toBe(
      'Ya no está 1 de sus conjuntos de anuncios',
    );
    expect(flagText({ kind: 'silent' }, 'leads', spanish, 'es')).toBe(
      'Sin clientes potenciales en la cuenta en 30 días',
    );
    expect(resultWordsIn('purchases', spanish).one).toBe('compra');
    const words = purchaseWordsOf('Citas agendadas');
    if (!words) throw new Error('no words');
    const named = messagesWithPurchaseWords({ scale: es }, words, 'es') as {
      scale: Record<string, string>;
    };
    expect(resultWordsIn('purchases', scaleIn('es', named.scale)).one).toBe('cita agendada');
  });
});
