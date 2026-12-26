import { describe, expect, it } from 'bun:test';
import { ALLOW_MARKER, findClientIds, isNeutralDigits, parseAddedLines } from './check-client-ids.mjs';

// Real-looking ids are assembled at runtime so this file passes its own guard.
const realLooking = (length: number) => '31415926'.repeat(3).slice(0, length);
const act = (digits: string) => ['act', digits].join('_');

describe('isNeutralDigits', () => {
  it('accepts placeholder shapes', () => {
    expect(isNeutralDigits('000000000000')).toBe(true);
    expect(isNeutralDigits('100000000000001')).toBe(true);
    expect(isNeutralDigits('700000000001001')).toBe(true);
    expect(isNeutralDigits('111111111111111')).toBe(true);
    expect(isNeutralDigits('1234567890123456')).toBe(true);
  });

  it('rejects digit strings that look like real platform ids', () => {
    expect(isNeutralDigits(realLooking(15))).toBe(false);
    expect(isNeutralDigits(realLooking(10))).toBe(false);
  });
});

describe('findClientIds', () => {
  it('flags real-looking ad-account ids and long Meta ids', () => {
    expect(findClientIds(`adAccountId: '${act(realLooking(15))}',`)).toEqual([act(realLooking(15))]);
    expect(findClientIds(`page_id: "${realLooking(16)}"`)).toEqual([realLooking(16)]);
    expect(findClientIds(`entity ${realLooking(18)} paused`)).toEqual([realLooking(18)]);
  });

  it('flags a short real ad-account id after act_ but not a short bare number', () => {
    expect(findClientIds(act(realLooking(9)))).toEqual([act(realLooking(9))]);
    expect(findClientIds(`spend: ${realLooking(9)}`)).toEqual([]);
  });

  it('reports an act_ id once, not again as a long id', () => {
    expect(findClientIds(act(realLooking(16)))).toEqual([act(realLooking(16))]);
  });

  it('passes neutral fixtures, limits, timestamps, hashes and decimals', () => {
    expect(findClientIds(`'${act('000000000000')}', '100000000000001'`)).toEqual([]);
    expect(findClientIds('Number.MAX_SAFE_INTEGER + 2 === 9007199254740993')).toEqual([]);
    expect(findClientIds('run home-draft-20261119204418100-79691eed')).toEqual([]);
    expect(findClientIds(`sha ${realLooking(16)}abcdef`)).toEqual([]);
    expect(findClientIds(`ratio 0.${realLooking(16)}`)).toEqual([]);
    expect(findClientIds(`compact_${realLooking(8)}`)).toEqual([]);
  });

  it('skips a line that carries the allow marker', () => {
    expect(findClientIds(`help article ${realLooking(15)} // ${ALLOW_MARKER}`)).toEqual([]);
  });
});

describe('parseAddedLines', () => {
  it('returns only added lines with their new line numbers', () => {
    const diff = [
      'diff --git a/x.ts b/x.ts',
      '--- a/x.ts',
      '+++ b/x.ts',
      '@@ -3,0 +4,2 @@',
      "+const a = 'one';",
      "+const b = 'two';",
      '@@ -10 +12 @@',
      "-const c = 'old';",
      "+const c = 'new';",
      'diff --git a/gone.ts b/gone.ts',
      '--- a/gone.ts',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-removed',
    ].join('\n');
    expect(parseAddedLines(diff)).toEqual([
      { file: 'x.ts', line: 4, text: "const a = 'one';" },
      { file: 'x.ts', line: 5, text: "const b = 'two';" },
      { file: 'x.ts', line: 12, text: "const c = 'new';" },
    ]);
  });
});
