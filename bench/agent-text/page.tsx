// The browser half of the agent-text bench: the real components, real React, real Chrome.
// Each op returns when React has committed; `flushSync` keeps every delta its own commit.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { JainaProse } from '../../src/components/paid-media/jaina/blocks/prose';
import { SafeMarkdown } from '../../src/components/ui/SafeMarkdown';
import { deltas, MARKED_ANSWER, PLAIN_ANSWER } from './fixture';

type Op = () => number;

// Work both sides can be held to exactly, whatever else the machine is doing: every element React
// creates. An answer torn down and rebuilt, or cut into many markdown roots, shows here.
let elements = 0;
const createElement = document.createElement.bind(document);
document.createElement = ((...args: Parameters<typeof createElement>) => {
  elements += 1;
  return createElement(...args);
}) as typeof document.createElement;
const strobe = globalThis as unknown as { __strobeCount?: (name: string) => void };

function mounted(run: (render: (node: React.ReactNode) => void) => void): number {
  const host = document.createElement('div');
  host.style.width = '640px';
  document.body.append(host);
  const root = createRoot(host);
  elements = 0;
  run((node) => {
    flushSync(() => root.render(node));
    // Layout is part of what a reader waits for.
    void host.offsetHeight;
  });
  const size = host.textContent?.length ?? 0;
  root.unmount();
  host.remove();
  for (let made = elements; made > 0; made -= 1) strobe.__strobeCount?.('elements');
  return size;
}

const TURNS = 30;

export const ops: Record<string, Op> = {
  streamMarked: () =>
    mounted((render) => {
      for (const text of deltas(MARKED_ANSWER))
        render(<JainaProse content={text} mode="streaming" isAnimating />);
      render(<JainaProse content={MARKED_ANSWER} mode="static" />);
    }),
  streamPlain: () =>
    mounted((render) => {
      for (const text of deltas(PLAIN_ANSWER))
        render(<SafeMarkdown content={text} mode="streaming" isAnimating variant="chat" />);
      render(<SafeMarkdown content={PLAIN_ANSWER} mode="static" variant="chat" />);
    }),
  openTranscript: () =>
    mounted((render) => {
      render(
        <>
          {Array.from({ length: TURNS }, (_, turn) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed fixture
            <JainaProse key={turn} content={`${turn}. ${MARKED_ANSWER}`} mode="static" />
          ))}
        </>,
      );
    }),
  // One turn streams while thirty finished ones sit above it: the parent re-renders per delta.
  streamUnderTranscript: () =>
    mounted((render) => {
      for (const text of deltas(PLAIN_ANSWER, 120))
        render(
          <>
            {Array.from({ length: TURNS }, (_, turn) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed fixture
              <JainaProse key={turn} content={`${turn}. ${MARKED_ANSWER}`} mode="static" />
            ))}
            <SafeMarkdown content={text} mode="streaming" isAnimating variant="chat" />
          </>,
        );
    }),
};

(globalThis as unknown as { agentText: typeof ops }).agentText = ops;
