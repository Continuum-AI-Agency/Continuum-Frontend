import { afterEach, expect, test } from 'bun:test';
import type { EditorTrack } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { TrackControls } from './TrackControls';

const labels = { visibility: 'Visibility', mute: 'Mute', lock: 'Lock' };

afterEach(cleanup);

test('track controls expose visibility, mute and lock and send only the requested change', () => {
  const track = {
    id: 'v1',
    name: 'Video',
    kind: 'video',
    enabled: true,
    muted: false,
    locked: false,
    clips: [],
  } as EditorTrack;
  const changes: unknown[] = [];
  const view = render(
    <TrackControls
      labels={labels}
      track={track}
      onTrackState={(_, state) => changes.push(state)}
    />,
  );
  const buttons = view.getAllByRole('button');
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
    'false',
    'false',
    'false',
  ]);
  for (const button of buttons) fireEvent.click(button);
  expect(changes).toEqual([{ enabled: false }, { muted: true }, { locked: true }]);
  view.rerender(
    <TrackControls
      labels={labels}
      track={{ ...track, enabled: false, muted: true, locked: true }}
      onTrackState={(_, state) => changes.push(state)}
    />,
  );
  expect(view.getAllByRole('button').map((button) => button.getAttribute('aria-pressed'))).toEqual([
    'true',
    'true',
    'true',
  ]);
});
