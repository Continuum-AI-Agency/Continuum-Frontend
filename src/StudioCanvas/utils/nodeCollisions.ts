import type { Node } from '@xyflow/react';

export type CollisionAlgorithmOptions = {
  maxIterations: number;
  overlapThreshold: number;
  margin: number;
  /**
   * The nodes that just moved or arrived. Only they — and whatever they push — are
   * checked, so an overlap the user left elsewhere stays put and a drop on a large
   * canvas costs its neighbourhood, not the whole graph. Omitted: every node is checked.
   */
  movedIds: ReadonlySet<string>;
};

export type CollisionAlgorithm = (
  nodes: Node[],
  options?: Partial<CollisionAlgorithmOptions>,
) => Node[];

type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  moved: boolean;
  node: Node;
};

function getBoxesFromNodes(nodes: Node[], margin: number = 0): Box[] {
  const boxes: Box[] = new Array(nodes.length);

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const width = node.measured?.width ?? node.width ?? 200;
    const height = node.measured?.height ?? node.height ?? 200;

    boxes[i] = {
      x: node.position.x - margin,
      y: node.position.y - margin,
      width: width + margin * 2,
      height: height + margin * 2,
      node,
      moved: false,
    };
  }

  return boxes;
}

// Bigger than a typical node, so most boxes sit in 1–4 cells.
const GRID_CELL = 400;

function cellRange(box: Box): [number, number, number, number] {
  return [
    Math.floor(box.x / GRID_CELL),
    Math.floor((box.x + box.width) / GRID_CELL),
    Math.floor(box.y / GRID_CELL),
    Math.floor((box.y + box.height) / GRID_CELL),
  ];
}

function buildGrid(boxes: Box[]): Map<string, number[]> {
  const grid = new Map<string, number[]>();
  boxes.forEach((box, index) => {
    const [x0, x1, y0, y1] = cellRange(box);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx}:${cy}`;
        const cell = grid.get(key);
        if (cell) cell.push(index);
        else grid.set(key, [index]);
      }
    }
  });
  return grid;
}

function neighbours(grid: Map<string, number[]>, box: Box): Set<number> {
  const found = new Set<number>();
  const [x0, x1, y0, y1] = cellRange(box);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      for (const index of grid.get(`${cx}:${cy}`) ?? []) found.add(index);
    }
  }
  return found;
}

/** Pushes A and B apart along the shallower axis; true when they overlapped. */
function separate(A: Box, B: Box, overlapThreshold: number): boolean {
  const dx = A.x + A.width * 0.5 - (B.x + B.width * 0.5);
  const dy = A.y + A.height * 0.5 - (B.y + B.height * 0.5);
  const px = (A.width + B.width) * 0.5 - Math.abs(dx);
  const py = (A.height + B.height) * 0.5 - Math.abs(dy);
  if (px <= overlapThreshold || py <= overlapThreshold) return false;

  if (px < py) {
    const moveAmount = (px / 2) * (dx > 0 ? 1 : -1);
    A.x += moveAmount;
    B.x -= moveAmount;
  } else {
    const moveAmount = (py / 2) * (dy > 0 ? 1 : -1);
    A.y += moveAmount;
    B.y -= moveAmount;
  }
  A.moved = B.moved = true;
  return true;
}

export const resolveCollisions: CollisionAlgorithm = (nodes, options = {}) => {
  const { maxIterations = 50, overlapThreshold = 0.5, margin = 20, movedIds } = options;
  const boxes = getBoxesFromNodes(nodes, margin);

  // Each pass checks only the active boxes against their grid neighbours; whatever a pass
  // pushes is active in the next, so a cascade still settles.
  let active = new Set<number>();
  boxes.forEach((box, index) => {
    if (!movedIds || movedIds.has(box.node.id)) active.add(index);
  });

  for (let iter = 0; iter <= maxIterations && active.size > 0; iter++) {
    const grid = buildGrid(boxes);
    const pushed = new Set<number>();

    for (const i of active) {
      for (const j of neighbours(grid, boxes[i])) {
        // A pair of two active boxes is visited once, from its lower index.
        if (j === i || (j < i && active.has(j))) continue;
        if (separate(boxes[i], boxes[j], overlapThreshold)) {
          pushed.add(i);
          pushed.add(j);
        }
      }
    }

    active = pushed;
  }

  return boxes.map((box) =>
    box.moved ? { ...box.node, position: { x: box.x + margin, y: box.y + margin } } : box.node,
  );
};
