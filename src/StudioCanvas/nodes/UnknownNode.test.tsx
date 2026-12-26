import { afterEach, describe, expect, it } from 'bun:test';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { cleanup, render, screen } from '@/components/library/__tests__/renderWithCreativeI18n';
import { CANVAS_NODE_TYPES_WITH_FOLD } from '../hooks/useFoldedGraph';
import { UnknownNode } from './UnknownNode';

afterEach(cleanup);

describe('UnknownNode', () => {
  it('is what the canvas mounts for a node type nothing registered', () => {
    expect(CANVAS_NODE_TYPES_WITH_FOLD.default).toBe(UnknownNode);
  });

  it('names the unregistered type instead of drawing React Flow’s default box', async () => {
    render(
      <ReactFlowProvider>
        <div style={{ width: 800, height: 600 }}>
          <ReactFlow
            nodeTypes={{ default: UnknownNode }}
            nodes={[{ id: 'n1', type: 'hologramGen', position: { x: 0, y: 0 }, data: {} }]}
            edges={[]}
          />
        </div>
      </ReactFlowProvider>,
    );

    const card = await screen.findByTestId('unknown-node');
    expect(card.textContent).toContain('Unknown node');
    expect(card.textContent).toContain('hologramGen');
  });
});
