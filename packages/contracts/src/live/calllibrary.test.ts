import { describe, expect, it } from 'bun:test';
import {
  CALL_RETENTION_DEFAULT,
  type CallLibraryRow,
  callCardQuoteSchema,
  callExtractionSchema,
  callLibraryHref,
  callLibraryOriginOf,
  callLibraryPath,
  callLibraryRoleMayChange,
  callLiveQuestionSchema,
  callPageResponseSchema,
  callRetentionInputSchema,
  callRetentionLabel,
  callRetentionNextRun,
  callTranscriptInputSchema,
  callTranscriptTxt,
  callWordsUntil,
  callsDueNextRun,
  chatCallCiteHref,
  chatCallMinuteLabel,
  liveCallSourceSchema,
  parseChatCallCite,
} from '../index';

const BRAND = '00000000-0000-4000-8000-00000000b4a1';
const CALL = '0c0c0c0c-1111-4222-8333-444444444444';

const row = (patch: Partial<CallLibraryRow>): CallLibraryRow => ({
  id: CALL,
  title: 'Revisión semanal',
  source: 'listen',
  format: 'txt',
  status: 'extracted',
  occurredAt: '2026-12-28T18:15:00.000Z',
  endedAt: null,
  durationSeconds: 2040,
  participants: [],
  counts: { decisions: 2, requests: 3, tasks: 3, tasksDone: 0 },
  board: null,
  words: { state: 'kept', until: '2027-03-28T18:15:00.000Z' },
  ...patch,
});

describe('the call library contract', () => {
  it('keeps the words 3 months, only the words, unless the brand says otherwise', () => {
    expect(CALL_RETENTION_DEFAULT).toMatchObject({ retainDays: 90, scope: 'words' });
  });

  it('accepts only the four retention choices', () => {
    for (const retainDays of [14, 90, 365, null])
      expect(callRetentionInputSchema.safeParse({ brandId: BRAND, retainDays, scope: 'words' }).success).toBe(true);
    for (const retainDays of [7, 30, 180, 0])
      expect(callRetentionInputSchema.safeParse({ brandId: BRAND, retainDays, scope: 'words' }).success).toBe(false);
    expect(callRetentionInputSchema.safeParse({ brandId: BRAND, retainDays: 90, scope: 'cards' }).success).toBe(false);
  });

  it('names each retention as the screens say it', () => {
    expect([14, 90, 365, null].map((d) => callRetentionLabel(d as 14 | 90 | 365 | null, 'es'))).toEqual([
      '2 semanas',
      '3 meses',
      '1 año',
      'hasta que alguien la borre',
    ]);
    expect(callRetentionLabel(90, 'en')).toBe('3 months');
  });

  it('lets only the owner and admins change the retention or delete', () => {
    expect(['owner', 'admin', 'operator', 'viewer', 'client', null].map(callLibraryRoleMayChange)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('counts the days from the call and says when the words go', () => {
    expect(callWordsUntil('2026-12-28T18:15:00.000Z', 90)).toBe('2027-03-28T18:15:00.000Z');
    expect(callWordsUntil('2026-12-28T18:15:00.000Z', null)).toBeNull();
  });

  it('runs at 04:20 in Mexico City (10:20 UTC), the next one after now', () => {
    expect(callRetentionNextRun(new Date('2026-12-29T15:00:00.000Z')).toISOString()).toBe('2026-12-30T10:20:00.000Z');
    expect(callRetentionNextRun(new Date('2026-12-29T09:00:00.000Z')).toISOString()).toBe('2026-12-29T10:20:00.000Z');
  });

  it('lists what the next run would take under a new retention (L4)', () => {
    const now = new Date('2026-12-29T15:00:00.000Z');
    const calls = [
      row({ id: 'a', occurredAt: '2026-12-28T18:00:00.000Z' }),
      row({ id: 'b', occurredAt: '2026-12-14T18:00:00.000Z' }),
      row({ id: 'c', occurredAt: '2026-11-25T16:00:00.000Z' }),
      row({ id: 'd', occurredAt: '2026-09-21T17:00:00.000Z', words: { state: 'gone', at: '2026-12-22T10:20:00.000Z', reason: 'retention', byName: null } }),
      row({ id: 'e', occurredAt: '2026-11-01T16:00:00.000Z', status: 'pending' }),
    ];
    expect(callsDueNextRun(calls, { retainDays: 14, scope: 'words' }, now).map((c) => c.id)).toEqual(['b', 'c']);
    expect(callsDueNextRun(calls, { retainDays: 14, scope: 'all' }, now).map((c) => c.id)).toEqual(['b', 'c', 'd']);
    expect(callsDueNextRun(calls, { retainDays: null, scope: 'words' }, now)).toEqual([]);
  });

  it('files a call heard in Live as `listen` and asks the uploader to confirm consent', () => {
    expect(liveCallSourceSchema.safeParse('listen').success).toBe(true);
    expect(callLibraryOriginOf('listen')).toBe('listen');
    expect(callLibraryOriginOf('paste')).toBe('file');
    expect(callLibraryOriginOf('upload')).toBe('file');
    expect(callLibraryOriginOf('granola')).toBe('granola');
    const input = { brandId: BRAND, source: 'paste', format: 'txt', text: 'Ana: hola', title: 'x', occurredAt: '2026-12-01' };
    expect(callTranscriptInputSchema.parse({ ...input, consent: true }).consent).toBe(true);
    expect(callTranscriptInputSchema.parse(input).consent).toBeUndefined();
  });

  it('reads a call, a card and a stream question whose words were purged', () => {
    const purged = { start: 4, end: 20, quote: '', speaker: 'Diego (cliente)', atSeconds: 492 };
    expect(
      callExtractionSchema.safeParse({
        questions: [],
        requests: [],
        decisions: [{ text: 'Subir 20% el presupuesto en enero', owner: 'Diego', span: purged }],
      }).success,
    ).toBe(true);
    expect(
      callCardQuoteSchema.safeParse({ text: '', speaker: 'Diego', side: 'client', atSeconds: 492, spanStart: 4, spanEnd: 20 }).success,
    ).toBe(true);
    expect(
      callLiveQuestionSchema.safeParse({
        index: 0,
        text: '¿Cuánto llevamos?',
        quote: '',
        spanStart: 0,
        spanEnd: 17,
        type: 'call-question',
        moduleId: null,
        chunkSeq: 1,
        placedMs: 3,
      }).success,
    ).toBe(true);
  });

  it('builds its paths and the Library link', () => {
    expect(callLibraryPath('page', CALL)).toBe(`/api/live/calls/${CALL}/page`);
    expect(callLibraryPath('library')).toBe('/api/live/calls/library');
    expect(callLibraryHref()).toBe('/library?section=calls');
    expect(callLibraryHref(CALL, 1322.7)).toBe(`/library?section=calls&call=${CALL}&at=1322`);
  });

  it('writes the .txt with the minute and who spoke on each line', () => {
    expect(
      callTranscriptTxt(
        'Revisión semanal',
        [
          { atSeconds: 12, side: 'agency', speaker: 'Ana', text: 'Arrancamos.' },
          { atSeconds: 3725, side: 'client', speaker: null, text: '¿Cuánto llevamos?' },
          { atSeconds: null, side: null, speaker: null, text: 'Sin minuto.' },
        ],
        'es',
      ),
    ).toBe('Revisión semanal\n\n[00:12] Ana (agencia): Arrancamos.\n[1:02:05] cliente: ¿Cuánto llevamos?\nSin minuto.\n');
  });

  it('parses a page with its words gone', () => {
    const page = {
      call: {
        ...row({ words: { state: 'gone', at: '2026-12-22T10:20:00.000Z', reason: 'retention', byName: null } }),
        language: 'es',
        byName: 'Ana',
      },
      retention: CALL_RETENTION_DEFAULT,
      canDelete: false,
      lines: [],
      decisions: [
        {
          title: 'Pautar solo en Meta y Google hasta marzo',
          who: 'Diego',
          side: 'client',
          atSeconds: 860,
          lineIdx: null,
          quote: null,
          state: 'none',
          executionId: null,
          executionState: null,
          cardStatus: null,
          platform: null,
          dueAt: null,
        },
      ],
      platform: [],
      tasks: [],
      board: null,
    };
    expect(callPageResponseSchema.safeParse(page).success).toBe(true);
  });
});

describe('a call minute cited in the chat', () => {
  it('round-trips the link Jaina writes', () => {
    const href = chatCallCiteHref(CALL, 1322.4);
    expect(href).toBe(`call:${CALL}#1322`);
    expect(parseChatCallCite(href)).toEqual({ callId: CALL, atSeconds: 1322 });
    expect(parseChatCallCite(`call:${CALL}`)).toEqual({ callId: CALL, atSeconds: null });
  });

  it('refuses anything that is not a call id', () => {
    expect(parseChatCallCite('https://example.com')).toBeNull();
    expect(parseChatCallCite('call:not-a-uuid#12')).toBeNull();
    expect(parseChatCallCite(`call:${CALL}#12; javascript:alert(1)`)).toBeNull();
  });

  it('says the minute as the answers do', () => {
    expect(chatCallMinuteLabel(1322)).toBe('min 22:02');
    expect(chatCallMinuteLabel(3723)).toBe('min 1:02:03');
  });
});
