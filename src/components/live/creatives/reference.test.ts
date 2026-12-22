import { describe, expect, it } from 'bun:test';
import { describeLiveReference, liveChatReferenceSchema } from '@continuum/contracts';
import { pieceOf, SYNTHETIC_BRAND } from './__fixtures__/creatives';
import { pieceReference } from './reference';

describe('a creative wall piece as a Live chat reference', () => {
  it('is a valid own-ad reference carrying its id, counts and money, never a rate', () => {
    const piece = pieceOf(1);
    const reference = pieceReference(SYNTHETIC_BRAND, piece);
    expect(liveChatReferenceSchema.parse(reference)).toEqual(reference);
    expect(reference).toMatchObject({ kind: 'own_ad', id: piece.adId, name: piece.name });
    expect(reference.kind === 'own_ad' && reference.figure).not.toContain(piece.ctr.label);
    const text = describeLiveReference(reference, 'en');
    expect(text).toContain(`ad_id: ${piece.adId}`);
    if (piece.thumbnailUrl) expect(text).not.toContain(piece.thumbnailUrl);
  });

  it('drops a link that is not http(s)', () => {
    const reference = pieceReference(
      SYNTHETIC_BRAND,
      pieceOf(2, { permalinkUrl: 'javascript:alert(1)' }),
    );
    expect(reference.kind === 'own_ad' && reference.permalinkUrl).toBeNull();
  });
});
