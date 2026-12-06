import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { DirectionSequence, SequenceResolvedShot } from '@continuum/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import { cleanup, render, screen, within } from '@/components/library/__tests__/renderWithCreativeI18n';

import { useStudioStore } from '../../stores/useStudioStore';
import type { SequenceNodeData, StudioNode } from '../../types';
import { SequenceNode } from './SequenceNode';

const ASSET = '11111111-1111-4111-8111-111111111111';
const SEQUENCE: DirectionSequence = [
  { id: 'hero', durationSec: 2.2, prompt: 'a red car' },
  { id: 'open', durationSec: 1.5, assetId: ASSET, label: 'Opening' },
  { id: 'mid', durationSec: 0.75, assetId: ASSET, inSec: 1 },
];
const resolved = (shotId: string, durationSec: number, inSec = 0): SequenceResolvedShot => ({
  shotId,
  assetId: ASSET,
  bucket: 'media-library',
  storagePath: `brand/${shotId}.mp4`,
  inSec,
  durationSec,
});

const renderNode = (data: SequenceNodeData, wired = true) => {
  useStudioStore.setState({
    brandId: 'brand-1',
    nodes: [
      { id: 'dir', type: 'direction', position: { x: 0, y: 0 }, data: { sequence: SEQUENCE } },
      { id: 'seq', type: 'sequence', position: { x: 400, y: 0 }, data },
    ] as StudioNode[],
    edges: wired
      ? [{ id: 'e', source: 'dir', sourceHandle: 'direction', target: 'seq', targetHandle: 'direction-in' }]
      : [],
  });
  return render(
    <ReactFlowProvider>
      <SequenceNode
        id="seq"
        type="sequence"
        data={data}
        selected={false}
        zIndex={0}
        isConnectable
        positionAbsoluteX={0}
        positionAbsoluteY={0}
        dragging={false}
        draggable
        selectable
        deletable
      />
    </ReactFlowProvider>,
  );
};

describe('SequenceNode', () => {
  beforeEach(() => useStudioStore.setState({ nodes: [], edges: [] }));
  afterEach(cleanup);

  it('asks for a Direction when none is wired', () => {
    renderNode({}, false);
    expect(screen.getByTestId('sequence-no-direction')).toBeTruthy();
    expect(screen.queryAllByTestId('sequence-shot')).toHaveLength(0);
  });

  it('lists the wired direction’s shots in direction order, before any run', () => {
    renderNode({});
    const rows = screen.getAllByTestId('sequence-shot');
    expect(rows.map((row) => row.dataset.shotId)).toEqual(['hero', 'open', 'mid']);
    expect(rows.map((row) => within(row).getByTestId('sequence-shot-seconds').textContent)).toEqual([
      '2.2s',
      '1.5s',
      '0.77s',
    ]);
    expect(rows[0].textContent).toContain('Generated on run');
    expect(rows[1].textContent).toContain('Not cut yet');
    expect(screen.queryAllByTestId('sequence-shot-thumbnail')).toHaveLength(0);
    expect(screen.queryByTestId('sequence-output')).toBeNull();
  });

  it('shows each resolved clip’s thumbnail at its in-point, its cut length, and the output video', () => {
    renderNode({
      resolvedShots: [resolved('hero', 2.2), resolved('open', 1.5), resolved('mid', 23 / 30, 1)],
      sequenceDurationSec: 4.4667,
      resolvedShotUrls: {
        hero: 'https://signed/hero.mp4',
        open: 'https://signed/open.mp4',
        mid: 'https://signed/mid.mp4',
      },
      generatedVideoUrl: 'https://signed/cut.mp4',
    });
    const rows = screen.getAllByTestId('sequence-shot');
    const thumbs = rows.map(
      (row) => (within(row).getByTestId('sequence-shot-thumbnail') as HTMLVideoElement).getAttribute('src'),
    );
    expect(thumbs).toEqual([
      'https://signed/hero.mp4#t=0.05',
      'https://signed/open.mp4#t=0.05',
      'https://signed/mid.mp4#t=1.05',
    ]);
    expect(rows.map((row) => within(row).getByTestId('sequence-shot-seconds').textContent)).toEqual([
      '2.2s',
      '1.5s',
      '0.77s',
    ]);
    expect(rows.every((row) => row.dataset.resolved === 'true')).toBe(true);
    expect(screen.getByTestId('sequence-output')).toBeTruthy();
  });
});
