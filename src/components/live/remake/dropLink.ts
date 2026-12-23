// Reading the link a remake gesture carries, apart from the drop zone so the Live canvas (which
// takes a drop anywhere on it) can read one without loading the zone and the cost dialog.

export const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;

/** The first link a drop carries: a dragged link (uri-list) or text that holds one. */
export function linkFromDrop(transfer: Pick<DataTransfer, 'getData'>): string | null {
  const list = transfer.getData('text/uri-list');
  const fromList = list
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  const candidate = fromList ?? transfer.getData('text/plain');
  return candidate.match(URL_IN_TEXT)?.[0] ?? null;
}
