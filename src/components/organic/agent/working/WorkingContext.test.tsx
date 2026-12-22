import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { englishMessages } from '@/i18n/__tests__/render';
import type { AgentMentionReference } from '@/lib/agent-references';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import { WorkingContext } from './WorkingContext';
import packet from './WorkingContext.messages.json';
import { pinStorageKey, readPins, regionBetween } from './workingContextModel';

const SIGNED = 'https://storage.test/hero.png?token=secret-signature';

const node = (id: string, label: string): AgentMentionReference => ({
  id,
  type: 'canvas_node',
  label,
  source: 'organic',
  metadata: {
    nodeId: id,
    roomId: 'room-1',
    outputKind: 'image',
    previewUrl: SIGNED,
    text: `Shot like ${SIGNED} at dusk`,
  },
});
const hero = node('hero', 'Hero shot');
const detail = node('detail', 'Detail shot');

let current: AgentMentionReference[] = [];
let send: () => void = () => {};
const onPrepare = mock((_text: string) => {});

/** The panel's half of the contract: it owns the chips, and a send empties them. */
function Composer({
  initial,
  sessionId = 'session-1',
  disabled = false,
}: {
  initial: AgentMentionReference[];
  sessionId?: string;
  disabled?: boolean;
}) {
  const [references, setReferences] = useState(initial);
  current = references;
  send = () => setReferences([]);
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...englishMessages, organic: { ...englishMessages.organic, ...packet.en } }}
      onError={(error) => {
        throw error;
      }}
    >
      <button type="button" onClick={() => send()}>
        send
      </button>
      <WorkingContext
        brandId="brand-1"
        userId="user-1"
        sessionId={sessionId}
        references={references}
        onChange={setReferences}
        onPrepare={onPrepare}
        disabled={disabled}
      />
    </NextIntlClientProvider>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const ids = () => current.map((reference) => reference.id);

beforeEach(() => {
  window.localStorage.clear();
  onPrepare.mockClear();
});
afterEach(() => {
  cleanup();
  useStudioStore.setState({ nodes: [], activeRoomId: undefined });
});

describe('WorkingContext', () => {
  it('renders nothing without references and removes a named one', () => {
    const { unmount } = render(<Composer initial={[]} />);
    expect(screen.queryByRole('region')).toBeNull();
    unmount();

    render(<Composer initial={[hero, detail]} />);
    fireEvent.click(button('Remove Hero shot'));
    expect(ids()).toEqual(['detail']);
  });

  it('keeps only pinned references across a send, until they are removed', () => {
    render(<Composer initial={[hero, detail]} />);
    fireEvent.click(button('Keep Hero shot attached'));
    expect(button('Keep Hero shot attached').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(button('send'));
    expect(ids()).toEqual(['hero']);
    expect(current[0]?.metadata?.previewUrl).toBe(SIGNED);

    fireEvent.click(button('Remove Hero shot'));
    expect(ids()).toEqual([]);
    expect(window.localStorage.length).toBe(0);
  });

  it('restores a pin and its lock after a reload, without storing a URL', () => {
    const first = render(<Composer initial={[hero]} />);
    fireEvent.click(button('Keep Hero shot attached'));
    fireEvent.click(button('Keep Hero shot unchanged'));
    const stored = window.localStorage.getItem(pinStorageKey('user-1', 'brand-1', 'session-1'));
    expect(stored).not.toContain('https:');
    expect(stored).not.toContain('secret-signature');
    first.unmount();

    render(<Composer initial={[]} />);
    expect(current[0]).toMatchObject({
      id: 'hero',
      metadata: { roomId: 'room-1', locked: true, text: 'Shot like  at dusk' },
    });

    // The Canvas loads after the panel, and gives the node its picture back.
    const live = { id: 'hero', type: 'image', position: { x: 0, y: 0 }, data: { image: SIGNED } };
    fireEvent.click(button('Keep Hero shot unchanged'));
    expect(current[0]?.metadata).not.toHaveProperty('locked');
    act(() =>
      useStudioStore.setState({ nodes: [live as unknown as StudioNode], activeRoomId: 'room-1' }),
    );
    return waitFor(() => expect(current[0]?.metadata?.previewUrl).toBe(SIGNED));
  });

  it('leaves pins in the conversation they belong to', () => {
    const view = render(<Composer initial={[hero, detail]} />);
    fireEvent.click(button('Keep Hero shot attached'));
    view.rerender(<Composer initial={[]} sessionId="session-2" />);
    expect(ids()).toEqual(['detail']);
    view.rerender(<Composer initial={[]} sessionId="session-1" />);
    expect(ids()).toEqual(['detail', 'hero']);
  });

  it('prepares a brief that names the items, the marked area and the locks', async () => {
    const region = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
    const marked = { ...hero, metadata: { ...hero.metadata, region, locked: true } };
    render(<Composer initial={[marked, detail]} />);
    fireEvent.click(button('Work with 2 items'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Combine' }));
    expect(onPrepare.mock.calls).toEqual([
      [
        'Combine the strongest parts of “Hero shot” and “Detail shot” into one new creative. ' +
          'In “Hero shot”, focus on the area 10% from the left and 20% from the top, 30% wide and 40% high. ' +
          'Keep “Hero shot” unchanged.',
      ],
    ]);
  });

  it('offers comparisons only with two items', async () => {
    render(<Composer initial={[hero]} />);
    fireEvent.click(button('Work with 1 item'));
    const compare = await screen.findByRole('menuitem', { name: 'Compare' });
    expect(compare.getAttribute('aria-disabled')).toBe('true');
    const variations = screen.getByRole('menuitem', { name: 'Make variations' });
    expect(variations.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('draws, corrects and clears a region on the image', () => {
    render(<Composer initial={[hero]} />);
    fireEvent.click(button('Inspect Hero shot'));
    const dialog = within(screen.getByRole('dialog'));
    const canvas = dialog.getByRole('group', { name: 'Area on Hero shot' });
    canvas.getBoundingClientRect = () => new DOMRect(100, 50, 200, 100);
    canvas.setPointerCapture = () => {};
    const at = (clientX: number, clientY: number) => ({
      clientX,
      clientY,
      button: 0,
      pointerId: 1,
      isPrimary: true,
    });

    // Dragged up and to the left, past the image's edge.
    fireEvent.pointerDown(canvas, at(200, 100));
    fireEvent.pointerMove(canvas, at(150, 60));
    expect(dialog.getByTestId('working-region')).toBeTruthy();
    fireEvent.pointerUp(canvas, at(50, 75));
    expect(current[0]?.metadata?.region).toEqual({ x: 0, y: 0.25, width: 0.5, height: 0.25 });

    const width = dialog.getByLabelText('Width %');
    fireEvent.change(width, { target: { value: '80' } });
    fireEvent.blur(width);
    expect(current[0]?.metadata?.region).toEqual({ x: 0, y: 0.25, width: 0.8, height: 0.25 });

    fireEvent.click(dialog.getByRole('button', { name: 'Clear area' }));
    expect(current[0]?.metadata).not.toHaveProperty('region');
  });

  it('still inspects, but changes nothing, while disabled', () => {
    render(<Composer initial={[hero]} disabled />);
    for (const name of [
      'Keep Hero shot attached',
      'Keep Hero shot unchanged',
      'Remove Hero shot',
      'Work with 1 item',
    ]) {
      expect((button(name) as HTMLButtonElement).disabled).toBe(true);
    }
    fireEvent.click(button('Inspect Hero shot'));
    const canvas = screen.getByRole('group', { name: 'Area on Hero shot' });
    fireEvent.pointerDown(canvas, { button: 0, isPrimary: true });
    fireEvent.pointerUp(canvas, { clientX: 50, clientY: 50 });
    expect(current).toEqual([hero]);
  });
});

it('ignores a click and corrupt storage', () => {
  expect(regionBetween({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 })).toBeNull();
  window.localStorage.setItem('broken', '{"not":"a list"');
  expect(readPins('broken')).toEqual([]);
});

it('carries the same keys and placeholders in every language', () => {
  const shape = (messages: Record<string, string>) =>
    Object.entries(messages).map(([key, text]) => [
      key,
      [...text.matchAll(/\{(\w+)[},]/g)].map((match) => match[1]).sort(),
    ]);
  expect(shape(packet.es)).toEqual(shape(packet.en));
  expect(shape(packet['pt-BR'])).toEqual(shape(packet.en));
});
