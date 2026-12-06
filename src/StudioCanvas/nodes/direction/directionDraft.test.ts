import { describe, expect, it } from 'bun:test';
import { formatDirection, readDirectionDraft, shotSeconds, shotTitle } from './directionDraft';

const ASSET = '11111111-1111-4111-8111-111111111111';

describe('readDirectionDraft', () => {
  it('accepts a valid sequence and returns it parsed', () => {
    const text = formatDirection([
      { id: 'a', durationSec: 1.5, assetId: ASSET, inSec: 0.5 },
      { id: 'b', durationSec: 2, prompt: 'a dog on a beach' },
    ]);
    const draft = readDirectionDraft(text);
    expect(draft.ok).toBe(true);
    if (draft.ok) expect(draft.sequence.map((shot) => shot.id)).toEqual(['a', 'b']);
  });

  it('names a JSON syntax error without a shot', () => {
    const draft = readDirectionDraft('[{"id": "a",');
    expect(draft.ok).toBe(false);
    if (!draft.ok) expect(draft.problems[0]).toMatch(/^Not valid JSON/);
  });

  it('names the shot and the field of a schema error', () => {
    const draft = readDirectionDraft(
      formatDirection([
        { id: 'intro', durationSec: 1, prompt: 'x' },
        { id: 'hero', durationSec: 45, prompt: 'y' },
      ]),
    );
    expect(draft.ok).toBe(false);
    if (!draft.ok) expect(draft.problems).toEqual([expect.stringMatching(/^shot "hero" · durationSec: /)]);
  });

  it('names a duplicate id by position and a shot with both sources', () => {
    const draft = readDirectionDraft(
      formatDirection([
        { id: 'a', durationSec: 1, prompt: 'x' },
        { id: 'a', durationSec: 1, prompt: 'y', assetId: ASSET },
      ]),
    );
    expect(draft.ok).toBe(false);
    if (!draft.ok) {
      expect(draft.problems).toContainEqual(expect.stringMatching(/^shot #2 · id: /));
      expect(draft.problems).toContainEqual(expect.stringMatching(/^shot "a" · assetId: /));
    }
  });
});

describe('shot display', () => {
  it('snaps seconds to the 30 fps grid', () => {
    expect(shotSeconds(0.76)).toBe('0.77s');
    expect(shotSeconds(2)).toBe('2s');
  });

  it('titles a shot by label, then prompt, then as a Library clip', () => {
    expect(shotTitle({ id: 'a', durationSec: 1, prompt: 'p', label: 'Open' })).toBe('Open');
    expect(shotTitle({ id: 'a', durationSec: 1, prompt: 'a dog' })).toBe('a dog');
    expect(shotTitle({ id: 'a', durationSec: 1, assetId: ASSET })).toBeNull();
  });
});
