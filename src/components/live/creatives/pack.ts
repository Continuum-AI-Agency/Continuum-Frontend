// How the wall lays its pieces out, pure. "El tamaño es el gasto": a piece's tile is a square of
// 1, 2 or 3 cells a side, by its spend against the wall's biggest spender (its area grows with the
// money). Pieces arrive biggest first, and are packed into SHELVES: a shelf is as tall as its first
// (biggest) tile, and smaller tiles stack in columns inside it, so the wall has no holes beside a
// big tile. A shelf is the unit the wall virtualizes: only the shelves near the viewport mount.
//
// The packing is prefix-stable: a next page appended to the list only changes the last shelf, so
// the tiles a person already sees do not move while the rest of the wall loads.

export type PackInput = { key: string; spend: number };

export type PackedTile = { key: string; span: number; column: number; row: number };

export type Shelf = { height: number; tiles: PackedTile[] };

/** 3 cells from half the top spend, 2 from 15 % of it, else 1 (never wider than the wall). */
export function spanOf(spend: number, topSpend: number, columns: number): number {
  const share = topSpend > 0 ? Math.max(0, spend) / topSpend : 0;
  const span = share >= 0.5 ? 3 : share >= 0.15 ? 2 : 1;
  return Math.max(1, Math.min(span, columns >= 6 ? 3 : columns >= 3 ? 2 : 1));
}

type Column = { start: number; width: number; used: number };

export function packWall(pieces: readonly PackInput[], columns: number): Shelf[] {
  const cols = Math.max(1, Math.floor(columns));
  const topSpend = pieces.reduce((max, piece) => Math.max(max, piece.spend), 0);
  const shelves: Shelf[] = [];
  let shelf: Shelf | null = null;
  let stacks: Column[] = [];
  let free = 0;
  for (const piece of pieces) {
    const span = spanOf(piece.spend, topSpend, cols);
    const stack: Column | undefined = shelf
      ? stacks.find(
          (column) => column.width === span && column.used + span <= (shelf as Shelf).height,
        )
      : undefined;
    if (shelf && stack) {
      shelf.tiles.push({ key: piece.key, span, column: stack.start, row: stack.used });
      stack.used += span;
      continue;
    }
    if (!shelf || free < span || span > shelf.height) {
      shelf = { height: span, tiles: [] };
      shelves.push(shelf);
      stacks = [];
      free = cols;
    }
    const column: Column = { start: cols - free, width: span, used: span };
    stacks.push(column);
    free -= span;
    shelf.tiles.push({ key: piece.key, span, column: column.start, row: 0 });
  }
  return shelves;
}

/** Columns that fit a width, a tile cell never narrower than `cell` pixels (at least 2). */
export const columnsFor = (width: number, cell = 96): number =>
  Math.max(2, Math.floor(Math.max(0, width) / cell));
