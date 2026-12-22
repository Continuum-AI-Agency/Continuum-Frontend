import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useRef } from 'react';
import { MENTION_DRAG_TYPE } from '@/components/chat/SessionContentTray';
import { englishMessages } from '@/i18n/__tests__/render';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { useCalendarStore } from '@/lib/organic/store';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import type { OrganicCalendarDraft } from '../../primitives/types';
import { proposalFixture } from '../../proposals/proposalFixture';
import { DirectionActions } from './DirectionActions';
import packet from './DirectionActions.messages.json';
import { linkedElements } from './directionReferences';
import { cleanRule, preferenceKey, readMemory } from './preferenceMemory';
import { clearDirectionDrop, directionDropAt } from './useDirectionDom';

const onPrepare = mock((_text: string, _refs?: AgentMentionSuggestion[]) => {});
const onPreferences = mock((_rules: string[]) => {});

const draft = {
  id: 'local-1',
  backendDraftId: 'saved-1',
  title: 'Summer launch',
  summary: '',
  status: 'draft',
  platforms: ['instagram'],
  dateLabel: '',
  timeLabel: '',
  format: 'Reel',
  captionPreview: '',
} as unknown as OrganicCalendarDraft;
const node = {
  id: 'node-1',
  type: 'image',
  position: { x: 0, y: 0 },
  data: { label: 'Hero shot' },
} as unknown as StudioNode;

function suggestion(
  type: AgentMentionSuggestion['type'],
  id: string,
  label: string,
): AgentMentionSuggestion {
  const reference = { id, type, label, source: 'organic' as const };
  return { key: `${type}:${id}`, ...reference, reference };
}

function Studio({ brandId = 'brand-1', userId = 'user-1', disabled = false }) {
  const panel = useRef<HTMLDivElement>(null);
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...englishMessages, organic: { ...englishMessages.organic, ...packet.en } }}
      onError={(error) => {
        throw error;
      }}
    >
      <div ref={panel}>
        <div data-assistant-message="m1">
          <p>Post at noon on Friday.</p>
        </div>
        <div data-assistant-message="m2">
          <p>Another reply.</p>
        </div>
        <button type="button" data-reference-id="saved-1">
          chip
        </button>
        <DirectionActions
          brandId={brandId}
          sessionId="session-1"
          userId={userId}
          panel={panel}
          onPrepare={onPrepare}
          onPreferences={onPreferences}
          disabled={disabled}
        />
      </div>
      <div className="react-flow" data-testid="canvas">
        <div className="react-flow__node" data-id="node-1" data-testid="node" />
      </div>
      <div data-tour-id="organic-list-content">
        <div data-draft-id="local-1" data-backend-draft-id="saved-1" data-testid="row">
          Summer launch
        </div>
        <button type="button" data-post-id="published:instagram:1789" data-testid="post">
          Spring recap
        </button>
        <button type="button" data-post-id="published:instagram:1790" data-testid="other-post">
          Winter recap
        </button>
        <button type="button" aria-roledescription="draggable" data-draft-id="local-1">
          week card
        </button>
      </div>
    </NextIntlClientProvider>
  );
}

function transfer(data: Record<string, string> = {}) {
  return {
    dropEffect: 'none',
    effectAllowed: 'uninitialized',
    getData: (type: string) => data[type] ?? '',
    setData: (type: string, value: string) => {
      data[type] = value;
    },
  };
}
function drag(from: HTMLElement, to: HTMLElement, carried?: AgentMentionSuggestion) {
  const dataTransfer = transfer(carried ? { [MENTION_DRAG_TYPE]: JSON.stringify(carried) } : {});
  fireEvent.dragStart(from, { dataTransfer });
  const refused = fireEvent.dragOver(to, { dataTransfer });
  fireEvent.drop(to, { dataTransfer });
  return !refused;
}
function highlight(text: string) {
  const range = document.createRange();
  range.selectNodeContents(screen.getByText(text));
  act(() => {
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
}
const reply = (id: string) =>
  within(document.querySelector(`[data-assistant-message="${id}"]`) as HTMLElement);

beforeEach(() => {
  localStorage.clear();
  onPrepare.mockClear();
  onPreferences.mockClear();
  useStudioStore.setState({ nodes: [node], activeRoomId: 'room-1' });
  useCalendarStore.setState({ days: [], backlogDrafts: [draft] });
});
afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  useStudioStore.setState({ nodes: [], activeRoomId: undefined });
  useCalendarStore.setState({ days: [], backlogDrafts: [] });
});

it('keeps the three catalogs in step', () => {
  const keys = Object.keys(packet.en);
  expect(keys.every((key) => key.startsWith('directionUx'))).toBe(true);
  expect(Object.keys(packet.es)).toEqual(keys);
  expect(Object.keys(packet['pt-BR'])).toEqual(keys);
});

describe('highlighted text', () => {
  it('prepares each direction with the passage and sends nothing itself', () => {
    render(<Studio />);
    for (const name of ['Rewrite', 'Shorten', 'Expand', 'Turn into creative']) {
      highlight('Post at noon on Friday.');
      fireEvent.click(screen.getByRole('button', { name }));
      expect(onPrepare.mock.lastCall?.[0]).toContain('“Post at noon on Friday.”');
      expect(screen.queryByRole('toolbar')).toBeNull();
    }
    expect(onPrepare).toHaveBeenCalledTimes(4);
  });

  it('ignores text outside a reply and waits while the composer is locked', () => {
    render(<Studio disabled />);
    highlight('Spring recap');
    expect(screen.queryByRole('toolbar')).toBeNull();
    highlight('Another reply.');
    expect(screen.getByRole('button', { name: 'Rewrite' }).hasAttribute('disabled')).toBe(true);
  });
});

describe('drags', () => {
  it('directs a metric at a creative with both references', () => {
    render(<Studio />);
    const kpi = suggestion('kpi', 'instagram:reach:30d', 'Reach');
    expect(drag(screen.getByText('chip'), screen.getByTestId('node'), kpi)).toBe(true);
    const [text, refs] = onPrepare.mock.lastCall ?? [];
    expect(text).toContain('aimed at improving “Reach”');
    expect(refs?.map((item) => item.reference?.id)).toEqual(['instagram:reach:30d', 'node-1']);
    expect(refs?.[1]?.reference?.metadata?.roomId).toBe('room-1');
  });

  it('directs a creative at a Planner row by its saved id', () => {
    render(<Studio />);
    const asset = suggestion('media_asset', 'asset-1', 'Beach still');
    expect(drag(screen.getByText('chip'), screen.getByTestId('row'), asset)).toBe(true);
    const [text, refs] = onPrepare.mock.lastCall ?? [];
    expect(text).toContain('Propose using “Beach still” as the creative');
    expect(refs?.map((item) => item.reference?.id)).toEqual(['asset-1', 'saved-1']);
  });

  it('directs one published post at another using their stored platform ids', () => {
    render(<Studio />);
    const post = screen.getByTestId('post');
    fireEvent.pointerOver(post);
    expect(post.draggable).toBe(true);
    drag(post, screen.getByTestId('other-post'));
    const [text, refs] = onPrepare.mock.lastCall ?? [];
    expect(text).toContain('Compare “Spring recap” with “Winter recap”');
    expect(refs?.map((item) => item.reference?.id)).toEqual(['1789', '1790']);
  });

  it('turns a highlighted passage dropped on the Canvas into a request', () => {
    render(<Studio />);
    highlight('Another reply.');
    drag(screen.getByText('Another reply.'), screen.getByTestId('canvas'));
    expect(onPrepare.mock.lastCall?.[0]).toContain('based on “Another reply.”');
  });

  it('leaves dnd-kit cards, foreign drags, self drops and a locked composer alone', () => {
    const view = render(<Studio />);
    const card = screen.getByText('week card');
    fireEvent.pointerOver(card);
    expect(card.hasAttribute('draggable')).toBe(false);
    expect(drag(card, screen.getByTestId('canvas'))).toBe(false);
    const self = suggestion('draft', 'saved-1', 'Summer launch');
    expect(drag(screen.getByText('chip'), screen.getByTestId('row'), self)).toBe(false);
    view.rerender(<Studio disabled />);
    const kpi = suggestion('kpi', 'reach', 'Reach');
    expect(drag(screen.getByText('chip'), screen.getByTestId('node'), kpi)).toBe(false);
    expect(onPrepare).not.toHaveBeenCalled();
  });

  it('answers a Canvas pointer drag over a post, never one that stays on the Canvas', () => {
    render(<Studio />);
    const original = document.elementsFromPoint;
    const at = { clientX: 1, clientY: 1 };
    try {
      fireEvent.pointerDown(screen.getByTestId('node'));
      document.elementsFromPoint = () => [screen.getByTestId('canvas')];
      expect(directionDropAt(at)).toBeNull();
      document.elementsFromPoint = () => [screen.getByTestId('row')];
      const drop = directionDropAt(at);
      expect(screen.getByTestId('row').hasAttribute('data-direction-drop')).toBe(true);
      drop?.attach({ kind: 'canvas', nodes: [node], roomId: 'room-1' });
      expect(onPrepare.mock.lastCall?.[1]?.map((item) => item.type)).toEqual([
        'canvas_node',
        'draft',
      ]);
      clearDirectionDrop();
      expect(screen.getByTestId('row').hasAttribute('data-direction-drop')).toBe(false);

      fireEvent.pointerDown(screen.getByText('week card'));
      expect(directionDropAt(at)).toBeNull();
      document.elementsFromPoint = () => [screen.getByTestId('node')];
      directionDropAt(at)?.attach({ kind: 'planner', drafts: [draft] });
      expect(onPrepare.mock.lastCall?.[0]).toContain('new version of “Hero shot”');
    } finally {
      document.elementsFromPoint = original;
    }
  });
});

describe('hover links', () => {
  it('links a chat chip and its Planner row in both directions, then clears', () => {
    render(<Studio />);
    const row = screen.getByTestId('row');
    const chip = screen.getByText('chip');
    fireEvent.pointerOver(chip);
    expect(row.hasAttribute('data-direction-linked')).toBe(true);
    fireEvent.pointerOver(row);
    expect(row.hasAttribute('data-direction-linked')).toBe(false);
    expect(chip.hasAttribute('data-direction-linked')).toBe(true);
    fireEvent.pointerOver(document.body);
    expect(document.querySelector('[data-direction-linked]')).toBeNull();
  });

  it('links a node to the row its proposal places it on', () => {
    render(<Studio />);
    const base = proposalFixture();
    const slot = base.input.placements[0];
    if (!slot) throw new Error('The fixture needs a placement');
    const proposal = proposalFixture({
      input: { ...base.input, placements: [{ ...slot, draftId: 'saved-1' }] },
      refToId: { [slot.ref]: 'node-1' },
      receipts: [],
    });
    const row = screen.getByTestId('row');
    const canvasNode = screen.getByTestId('node');
    expect(linkedElements(canvasNode, proposal)).toContain(row);
    expect(linkedElements(row, proposal)).toContain(canvasNode);
    expect(linkedElements(canvasNode, null)).not.toContain(row);
  });
});

describe('feedback and brand memory', () => {
  const rate = (reason: string) => {
    fireEvent.click(reply('m1').getByRole('button', { name: 'Needs work' }));
    fireEvent.click(reply('m1').getByRole('button', { name: reason }));
  };

  it('keeps an edited suggestion only once it is accepted, and reports it', () => {
    render(<Studio />);
    rate('Too long');
    const key = preferenceKey('user-1', 'brand-1');
    expect(readMemory(key)).toMatchObject({ enabled: false, rules: [], feedback: {} });
    expect(onPreferences.mock.calls.every(([rules]) => rules.length === 0)).toBe(true);

    fireEvent.change(reply('m1').getByLabelText('Remember this for the brand?'), {
      target: { value: 'Two sentences at most.' },
    });
    fireEvent.click(reply('m1').getByRole('button', { name: 'Remember' }));
    expect(onPreferences.mock.lastCall?.[0]).toEqual(['Two sentences at most.']);
    expect(readMemory(key)).toMatchObject({
      enabled: true,
      rules: ['Two sentences at most.'],
      feedback: { 'session-1:m1': { vote: 'down', reason: 'length' } },
    });
    const other = reply('m2').getByRole('button', { name: 'Needs work' });
    expect(other.getAttribute('aria-pressed')).toBe('false');
  });

  it('does not suggest a dismissed reason again', () => {
    render(<Studio />);
    rate('Wrong tone');
    fireEvent.click(reply('m1').getByRole('button', { name: 'Dismiss' }));
    fireEvent.click(reply('m1').getByRole('button', { name: 'Wrong tone' }));
    expect(reply('m1').queryByLabelText('Remember this for the brand?')).toBeNull();
    fireEvent.click(reply('m1').getByRole('button', { name: 'Ask for a new version' }));
    expect(onPrepare.mock.lastCall?.[0]).toBe(
      'Revise the reply that starts “Post at noon on Friday.”. What was wrong: Wrong tone.',
    );
  });

  it('can be edited, forgotten and turned off, and never crosses brand or person', async () => {
    const saved = { enabled: true, rules: ['Be brief.'], dismissed: [], feedback: {} };
    localStorage.setItem(preferenceKey('user-1', 'brand-1'), JSON.stringify(saved));
    const view = render(<Studio />);
    expect(onPreferences.mock.lastCall?.[0]).toEqual(['Be brief.']);
    fireEvent.click(screen.getByRole('button', { name: '1 brand preference on' }));
    const input = await screen.findByLabelText('Edit preference: Be brief.');
    fireEvent.change(input, { target: { value: 'Be warm.' } });
    fireEvent.blur(input);
    expect(onPreferences.mock.lastCall?.[0]).toEqual(['Be warm.']);
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(onPreferences.mock.lastCall?.[0]).toEqual([]));
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(onPreferences.mock.lastCall?.[0]).toEqual(['Be warm.']));

    view.rerender(<Studio brandId="brand-2" />);
    expect(onPreferences.mock.lastCall?.[0]).toEqual([]);
    view.rerender(<Studio userId="user-2" />);
    expect(onPreferences.mock.lastCall?.[0]).toEqual([]);
    view.rerender(<Studio />);
    fireEvent.click(await screen.findByRole('button', { name: 'Forget preference: Be warm.' }));
    expect(readMemory(preferenceKey('user-1', 'brand-1')).rules).toEqual([]);
  });

  it('never stores a link, and reads damaged storage as empty', () => {
    expect(cleanRule('  Match https://x.test/a?token=abc \n our look ')).toBe('Match our look');
    localStorage.setItem('damaged', '{"enabled":1}');
    expect(readMemory('damaged')).toMatchObject({ enabled: false, rules: [] });
  });
});
