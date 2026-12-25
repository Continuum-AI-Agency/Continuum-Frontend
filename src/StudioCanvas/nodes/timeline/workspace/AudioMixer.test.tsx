import { afterEach, expect, test } from 'bun:test';
import { createEditorProjectV2, editorProjectV2Schema } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@/components/library/__tests__/renderWithCreativeI18n';
import { editorAudioTracks } from '../../../utils/splice/timelineAudioEnvelope';
import { AudioMixer } from './AudioMixer';
import { createPlayheadStore } from './playheadStore';
import { simulate } from './timelineEdits';

afterEach(cleanup);
test('solo isolates the music in the audio plan and mute leaves the picture in place', () => {
  const project = editorProjectV2Schema.parse({
    ...createEditorProjectV2({ projectId: 'mix', title: 'Mix', width: 640, height: 640 }),
    durationSec: 10,
    tracks: ['video', 'audio'].map((kind, order) => ({
      id: kind,
      name: kind,
      kind,
      order,
      clips: [
        {
          id: kind + '-1',
          kind,
          timelineStartSec: 0,
          durationSec: 10,
          source: { sourceType: 'library_asset', assetId: kind, renditionId: 'v1' },
        },
      ],
    })),
  });
  let result = project;
  const view = render(
    <AudioMixer
      project={project}
      store={createPlayheadStore()}
      onEdit={(build) => {
        const edit = typeof build === 'function' ? build(project) : build;
        if (edit) result = simulate(project, edit.forward);
      }}
    />,
  );
  fireEvent.click(view.getAllByRole('button', { name: 'Solo' })[1]!);
  expect(editorAudioTracks(result).map((t) => t.kind)).toEqual(['audio']);
  fireEvent.click(view.getAllByRole('button', { name: 'Mute' })[0]!);
  expect(result.tracks[0]).toMatchObject({
    enabled: true,
    clips: [{ audioEnabled: false, enabled: true }],
  });
});
