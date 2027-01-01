// QA W53 (reporte-viernes «abierto»): a task's card in Ejecutar showed «Due» and the raw ISO
// instant for a Spanish brand, because `due` had no words here. Its two rows read as the rest of
// the card: the field in the brand's language, the date as a person says it.
import { describe, expect, it } from 'bun:test';
import { executionDiffRowWords } from './executions';

const due = { field: 'due', label: 'Due', before: null, after: '2027-01-08T18:00:00.000Z' };
const owner = { field: 'owner', label: 'Owner', before: null, after: 'Ana' };

describe('a task’s rows on the Ejecutar card', () => {
  it('say «Responsable» and «Para cuándo» with the day, for a Spanish brand', () => {
    expect(executionDiffRowWords(owner, null, 'es')).toEqual({
      label: 'Responsable',
      before: '—',
      after: 'Ana',
    });
    expect(executionDiffRowWords(due, null, 'es')).toEqual({
      label: 'Para cuándo',
      before: '—',
      after: 'vie 8 ene',
    });
  });

  it('say «Owner» and «Due» with the day, for an English brand', () => {
    expect(executionDiffRowWords(owner, null, 'en').label).toBe('Owner');
    expect(executionDiffRowWords(due, null, 'en')).toEqual({
      label: 'Due',
      before: '—',
      after: 'Fri, Jan 8',
    });
  });

  it('keep a due value that is not a date as written', () => {
    expect(executionDiffRowWords({ ...due, after: 'next week' }, null, 'es').after).toBe(
      'next week',
    );
  });
});
