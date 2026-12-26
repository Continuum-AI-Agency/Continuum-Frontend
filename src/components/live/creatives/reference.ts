// A piece of the creative wall (one of the brand's own ads) as the typed reference the Live chat
// hands Jaina when it is dragged in or sent with "Ask Jaina" (../composer/references.ts).

import type { CreativePiece, LiveChatReference, LiveFigure } from '@continuum/contracts';

const figureText = (figure: LiveFigure): string | null => {
  // Counts and money only: a rate's scale (fraction or points) is the renderer's to say.
  if (figure.value === null || (figure.unit !== 'count' && figure.unit !== 'currency')) return null;
  const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(figure.value);
  return `${figure.label}: ${amount}${figure.currency ? ` ${figure.currency}` : ''}`;
};

const httpUrl = (value: string | null): string | null =>
  value && /^https?:\/\//i.test(value) ? value : null;

export function pieceReference(
  brandId: string,
  piece: CreativePiece,
): Extract<LiveChatReference, { kind: 'own_ad' }> {
  const figures = [piece.spend, piece.results, piece.costPerResult]
    .map(figureText)
    .filter((text): text is string => text !== null);
  return {
    kind: 'own_ad',
    brandId,
    id: piece.adId,
    name: piece.name.slice(0, 200),
    format: piece.format,
    angle: null,
    verdict: piece.fatigued ? 'fatigued' : piece.performance.tone,
    figure: figures.length ? figures.join(' · ').slice(0, 200) : null,
    permalinkUrl: httpUrl(piece.permalinkUrl),
    thumbnailUrl: piece.thumbnailUrl,
  };
}
