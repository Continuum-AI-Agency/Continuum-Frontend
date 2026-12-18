import { afterEach, expect, mock, test } from 'bun:test';
import { createEditorProjectV2, lookEffectInstance } from '@continuum/contracts';
import {
  act,
  cleanup,
  fireEvent,
  render,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { placeAssetEdit, simulate } from '@/StudioCanvas/nodes/timeline/workspace/timelineEdits';
import type { RunVideoEditorOp } from '../types';

mock.module('@/components/ui/slider-field', () => ({
  SliderField: ({ onCommit }: { onCommit: (value: number) => void }) => (
    <button type="button" onClick={() => onCommit(0.8)}>
      Adjust strength
    </button>
  ),
}));
const { LookSection } = await import('./ClipMotionSections');
afterEach(cleanup);

test('removing a look cancels its pending strength edit', async () => {
  const empty = createEditorProjectV2({ projectId: 'p', title: 'Cut', width: 1080, height: 1920 });
  const edit = placeAssetEdit(
    empty,
    {
      assetId: 'a',
      versionId: 'v',
      kind: 'video',
      title: 'Shot',
      durationSec: 4,
      origin: 'project',
    },
    { atSec: 0 },
  );
  if (!edit) throw new Error('no edit');
  const clip = simulate(empty, edit.forward).tracks[0]?.clips[0];
  if (!clip || clip.kind !== 'video') throw new Error('no video');
  const calls: unknown[] = [];
  const runOp = (async (op: string, input: unknown) => {
    calls.push({ op, input });
  }) as RunVideoEditorOp;
  const view = render(
    <ToastProvider>
      <LookSection
        clip={{ ...clip, effects: [lookEffectInstance('vhs', { id: 'look', strength: 0.6 })] }}
        runOp={runOp}
      />
    </ToastProvider>,
  );
  fireEvent.click(view.getByRole('button', { name: 'Adjust strength' }));
  fireEvent.click(view.getByRole('button', { name: 'Remove VHS' }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  expect(calls).toEqual([
    { op: 'apply_effect', input: { clipId: clip.id, effect: 'vhs', remove: true } },
  ]);
});
