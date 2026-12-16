import { describe, expect, it } from 'bun:test';
import { actionProposal } from './ChatActions';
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
  const now = new Date('2026-12-15T12:00:00.000Z');

  it('files a free team task, due in a week, with the marks read as plain text', () => {
    const proposal = actionProposal(
      {
        priority: 'high',
        text: 'Pausar `Video A` en [risk: $201 MXN]',
        impact: '−$11 MXN',
        why: 'Su CTR cayó a [risk: 1.2% | -0.7 pp]',
      },
      { key: 'live-chat:turn-1:0', owner: 'Por asignar', now },
    );
    expect(proposal).toEqual({
      title: 'Pausar Video A en $201 MXN',
      summary: '−$11 MXN',
      source: 'live_chat',
      category: 'change',
      steps: [
        {
          title: 'Pausar Video A en $201 MXN',
          params: {
            kind: 'human_task',
            owner: { userId: null, name: 'Por asignar', side: 'team' },
            dueAt: '2026-12-22T12:00:00.000Z',
            instructions: 'Pausar Video A en $201 MXN\n\n−$11 MXN\n\nSu CTR cayó a 1.2% (-0.7 pp)',
          },
        },
      ],
      idempotencyKey: 'live-chat:turn-1:0',
    });
  });

  it('an action with no impact files no summary', () => {
    const proposal = actionProposal(
      { priority: 'low', text: 'Probar un creativo nuevo', impact: null, why: null },
      { key: 'live-chat:turn-1:1', owner: 'Unassigned', now },
    );
    expect('summary' in proposal).toBe(false);
  });
});
