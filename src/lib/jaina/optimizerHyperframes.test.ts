import { describe, expect, it } from 'bun:test';
import { JAINA_UI_DATA_PART, type JainaUIMessage } from '@continuum/contracts';
import { optimizerHyperframesOf, toJainaChatMessage } from './uiMessageProjection';

type Part = Record<string, unknown>;

const uiMessage = (parts: Part[]): JainaUIMessage =>
  ({ id: 'msg_hyperframe', role: 'assistant', parts }) as unknown as JainaUIMessage;

const frameSet = {
  read_id: 'read-2026-10-11',
  read_day: '2026-10-11',
  frames: [
    {
      candidate_id: 'dead_tail:account',
      detector: 'dead_tail',
      composition: 'figure-top',
      bucket: 'hyperframes-compositions',
      path: 'brand-1/optimizer/hf-card.html',
      width: 1080,
      height: 1080,
      duration_seconds: 6,
    },
  ],
};

const hyperframePart = (data: unknown): Part => ({
  type: JAINA_UI_DATA_PART.optimizerHyperframe,
  id: 'run:optimizer-hyperframe:read-2026-10-11:dead_tail:account',
  data,
});

describe('optimizer HyperFrame transcript projection', () => {
  it('projects exact validated pointers and original frame metadata', () => {
    const message = uiMessage([hyperframePart(frameSet)]);

    expect(optimizerHyperframesOf(message)).toEqual([frameSet]);
    expect(toJainaChatMessage(message, { isStreaming: false }).optimizerHyperframes).toEqual([
      frameSet,
    ]);
  });

  it('drops malformed payloads instead of exposing an unvalidated storage pointer', () => {
    expect(optimizerHyperframesOf(uiMessage([hyperframePart({ ...frameSet, frames: [] })]))).toEqual(
      [],
    );
    expect(
      optimizerHyperframesOf(
        uiMessage([
          hyperframePart({
            ...frameSet,
            frames: [{ ...frameSet.frames[0], public_url: 'https://example.test/frame.html' }],
          }),
        ]),
      ),
    ).toEqual([]);
  });

  it('does not add an empty HyperFrame field when no data part arrived', () => {
    expect(toJainaChatMessage(uiMessage([{ type: 'text', text: 'Done.' }]), { isStreaming: false }))
      .not.toHaveProperty('optimizerHyperframes');
  });
});
