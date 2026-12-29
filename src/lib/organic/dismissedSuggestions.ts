import { getItem, setItem } from '@/lib/storage/brandScopedStorage';

// Declining a suggested image is a preference of this browser, not an edit: the draft row stays
// as it is, so nothing is saved, approved again or generated because of it.
const KEY = 'organic:dismissed-library-suggestions';
const MAX_REMEMBERED = 200;

const entryOf = (draftId: string, assetId: string) => `${draftId}/${assetId}`;

function read(brandId: string): string[] {
  try {
    const stored: unknown = JSON.parse(getItem(KEY, brandId) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry) => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

export function isSuggestionDismissed(brandId: string, draftId: string, assetId: string): boolean {
  return read(brandId).includes(entryOf(draftId, assetId));
}

export function dismissSuggestion(brandId: string, draftId: string, assetId: string): void {
  const entry = entryOf(draftId, assetId);
  const rest = read(brandId).filter((held) => held !== entry);
  try {
    setItem(KEY, brandId, JSON.stringify([entry, ...rest].slice(0, MAX_REMEMBERED)));
  } catch {
    // Storage can be full or blocked; the offer is still hidden until the panel is reopened.
  }
}
