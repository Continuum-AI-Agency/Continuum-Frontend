import { describe, expect, it } from 'bun:test';
import { actionProposal, defaultDueOf, prepareMessage } from './ChatActions';
import { splitLead } from './ChatAnswer';

describe('splitLead', () => {
  it('takes the first sentence as the lead and keeps the rest', () => {
    expect(splitLead('Subió 18% por un video cansado. El resto se mantuvo.\n\nDetalle.')).toEqual({
      lead: 'Subió 18% por un video cansado.',
      rest: 'El resto se mantuvo.\n\nDetalle.',
    });
  });

  it('a one-sentence answer is all lead', () => {
    expect(splitLead('Listo, lo quité.')).toEqual({ lead: 'Listo, lo quité.', rest: '' });
  });

  it('a list, a heading or a long first sentence gives no lead', () => {
    for (const text of ['- uno\n- dos', '### Resumen\n\nTexto.', `${'palabra '.repeat(40)}.`]) {
      expect(splitLead(text).lead).toBe('');
    }
  });

  it('a first paragraph of several lines (figures one per line) gives no lead', () => {
    expect(splitLead('Gasto: $1\nCosto: $2').lead).toBe('');
  });
});

describe('actionProposal', () => {
  const ana = { userId: '00000000-0000-4000-8000-0000000000a1', name: 'Ana', side: 'team' as const };

  it('files a free task with its person and date, the marks read as plain text', () => {
    const proposal = actionProposal(
      {
        priority: 'high',
        kind: 'task',
        text: 'Grabar `Video A` nuevo antes de [risk: $201 MXN]',
        impact: '−$11 MXN',
        why: 'Su CTR cayó a [risk: 1.2% | -0.7 pp]',
      },
      { key: 'live-chat:turn-1:0', owner: ana, dueAt: '2026-12-22T12:00:00.000Z' },
    );
    expect(proposal).toEqual({
      title: 'Grabar Video A nuevo antes de $201 MXN',
      summary: '−$11 MXN',
      source: 'live_chat',
      category: 'weekly_task',
      steps: [
        {
          title: 'Grabar Video A nuevo antes de $201 MXN',
          params: {
            kind: 'human_task',
            owner: ana,
            dueAt: '2026-12-22T12:00:00.000Z',
            instructions:
              'Grabar Video A nuevo antes de $201 MXN\n\n−$11 MXN\n\nSu CTR cayó a 1.2% (-0.7 pp)',
          },
        },
      ],
      idempotencyKey: 'live-chat:turn-1:0',
    });
  });

  it('a task for the client is a client blocker', () => {
    const proposal = actionProposal(
      { priority: 'low', kind: 'task', text: 'Enviar las fotos', impact: null, why: null },
      {
        key: 'live-chat:turn-1:1',
        owner: { ...ana, side: 'client' },
        dueAt: '2026-12-22T12:00:00.000Z',
      },
    );
    expect(proposal.category).toBe('client_blocker');
    expect('summary' in proposal).toBe(false);
  });
});

describe('prepareMessage', () => {
  const ask = (platform: string | null, text: string) =>
    platform ? `Prepara este cambio en ${platform} para aplicarlo: ${text}` : `Prepara: ${text}`;

  it('names the platform and the exact change, without the marks', () => {
    expect(
      prepareMessage(
        {
          priority: 'high',
          kind: 'change',
          platform: 'meta',
          text: 'Bajar `Prospección – Video 15s` de $500 a $400 por día',
          impact: null,
          why: null,
        },
        ask,
      ),
    ).toBe('Prepara este cambio en Meta para aplicarlo: Bajar Prospección – Video 15s de $500 a $400 por día');
  });

  it('an older line without its kind asks without a platform', () => {
    expect(
      prepareMessage({ priority: 'low', text: 'Probar un creativo nuevo', impact: null, why: null }, ask),
    ).toBe('Prepara: Probar un creativo nuevo');
  });
});

describe('defaultDueOf', () => {
  it('is a week later, as a date input value', () => {
    expect(defaultDueOf(new Date(2026, 11, 28, 10))).toBe('2027-01-04');
  });
});
