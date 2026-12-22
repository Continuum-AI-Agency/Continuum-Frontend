import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { ReactFlowProvider } from '@xyflow/react';
import type { ComponentType } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { useStudioStore } from '../../stores/useStudioStore';
import { InstagramPullNode } from './InstagramPullNode';
import { UnsplashSearchNode } from './UnsplashSearchNode';

const NODE_ID = 'source-1';
const updateNodeData = mock();
const realUpdateNodeData = useStudioStore.getState().updateNodeData;

// biome-ignore lint/suspicious/noExplicitAny: NodeProps is generic over the node's data.
function renderNode(Node: ComponentType<any>, type: string, data: Record<string, unknown>) {
  return render(
    <ReactFlowProvider initialNodes={[{ id: NODE_ID, position: { x: 0, y: 0 }, data }]}>
      <Node
        id={NODE_ID}
        type={type}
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
}

const unsplashRun = {
  ranAt: '2026-12-06T10:00:00.000Z',
  items: [
    {
      url: 'https://images.unsplash.com/photo-1?ixid=a&w=1080',
      thumbUrl: 'https://images.unsplash.com/photo-1?w=200',
      attribution: {
        provider: 'unsplash',
        photographerName: 'Ana Lima',
        photographerUrl: 'https://unsplash.com/@ana?utm_source=continuum&utm_medium=referral',
        sourceUrl: 'https://unsplash.com/photos/1?utm_source=continuum&utm_medium=referral',
      },
    },
  ],
};

beforeEach(() => {
  useStudioStore.setState({ updateNodeData });
  updateNodeData.mockClear();
});

afterEach(() => {
  cleanup();
  useStudioStore.setState({ updateNodeData: realUpdateNodeData });
});

describe('UnsplashSearchNode', () => {
  it('says it runs on every Run before its first run, with one image output', () => {
    const { container } = renderNode(UnsplashSearchNode, 'unsplashSearch', { query: '', count: 6 });

    expect(screen.getByText('Runs on every Run')).toBeDefined();
    const handles = [...container.querySelectorAll('[data-handleid]')].map((handle) => [
      handle.getAttribute('data-handlepos'),
      handle.getAttribute('data-handleid'),
    ]);
    expect(handles).toEqual([['right', 'image']]);
  });

  it('writes the query through the node-data update path', () => {
    renderNode(UnsplashSearchNode, 'unsplashSearch', { query: '', count: 6 });

    fireEvent.change(screen.getByRole('textbox', { name: 'Search Unsplash' }), {
      target: { value: 'linen shirts' },
    });

    expect(updateNodeData).toHaveBeenCalledWith(NODE_ID, { query: 'linen shirts' });
  });

  it('shows the count and credits every photo of the last run to its photographer', () => {
    renderNode(UnsplashSearchNode, 'unsplashSearch', {
      query: 'linen',
      count: 4,
      sourceRun: unsplashRun,
    });

    expect(
      (screen.getByRole('textbox', { name: 'Results per run' }) as HTMLInputElement).value,
    ).toBe('4');
    expect(screen.queryByText('Runs on every Run')).toBeNull();
    const credit = screen.getByRole('link', { name: 'Ana Lima' });
    expect(credit.getAttribute('href')).toBe(unsplashRun.items[0].attribution.photographerUrl);
    expect(screen.getByRole('link', { name: 'Unsplash' }).getAttribute('href')).toBe(
      unsplashRun.items[0].attribution.sourceUrl,
    );
    expect(credit.parentElement?.textContent).toBe('Photo by Ana Lima on Unsplash');
  });
});

describe('InstagramPullNode', () => {
  it('writes the handle, and an empty one is the brand account', () => {
    renderNode(InstagramPullNode, 'instagramPull', { handle: '', count: 6 });

    const field = screen.getByRole('textbox', { name: 'Instagram account' }) as HTMLInputElement;
    expect(field.placeholder).toBe("@handle, or empty for your brand's account");
    fireEvent.change(field, { target: { value: 'acme' } });

    expect(updateNodeData).toHaveBeenCalledWith(NODE_ID, { handle: 'acme' });
  });

  it('shows the last run linked to its posts and the account it read', () => {
    renderNode(InstagramPullNode, 'instagramPull', {
      handle: '',
      count: 6,
      sourceRun: {
        ranAt: '2026-12-06T10:00:00.000Z',
        account: 'acme_brand',
        items: [
          {
            assetId: 'a1',
            assetVersionId: 'v1',
            thumbUrl: 'https://cdn.example.com/p1.jpg',
            permalink: 'https://www.instagram.com/p/abc/',
          },
        ],
      },
    });

    expect(screen.getByRole('link').getAttribute('href')).toBe('https://www.instagram.com/p/abc/');
    expect(screen.getByText('From @acme_brand')).toBeDefined();
  });
});
