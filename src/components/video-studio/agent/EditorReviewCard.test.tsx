import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import type { EditorProjectV2 } from '@continuum/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { reviewFixture } from './reviewFixture';

const { project, review } = reviewFixture();
const read = mock(async () => project);
const approve = mock(async () => undefined);
mock.module('@/lib/api/videoProjects.client', () => ({ getVideoProject: read }));
mock.module('@/lib/api/videoEditorAgent.client', () => ({ approveVideoEditorReview: approve }));
mock.module('@/StudioCanvas/nodes/timeline/useClipPreviewUrls', () => ({
  useExactPreviewUrls: () => new Map(),
}));
mock.module('@/StudioCanvas/nodes/timeline/workspace/EditStage', () => ({
  EditStage: ({ project }: { project: EditorProjectV2 }) => (
    <output>Markers {project.markers.length}</output>
  ),
}));
const { EditorReviewCard } = await import('./EditorReviewCard');
afterEach(() => {
  cleanup();
  approve.mockClear();
  read.mockClear();
});
afterAll(() => mock.restore());
const click = (label: string) => fireEvent.click(screen.getByRole('button', { name: label }));
test('comparing a proposed edit does not save it, approval posts the reviewed batch once', async () => {
  const reload = mock(async () => undefined);
  render(<EditorReviewCard review={review} onApplied={reload} />);
  expect(read).not.toHaveBeenCalled();
  expect(screen.queryByText('Approve and save')).toBeNull();
  click('Compare edits');
  await screen.findByText('Markers 1');
  click('Before');
  await screen.findByText('Markers 0');
  expect(screen.getByRole('button', { name: 'Approve and save' }).hasAttribute('disabled')).toBe(
    true,
  );
  expect(approve).not.toHaveBeenCalled();
  click('After');
  click('Approve and save');
  await screen.findByText('Changes saved');
  expect(approve).toHaveBeenCalledTimes(1);
  expect(approve).toHaveBeenCalledWith(review);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('a mismatch and dismissal both leave the project alone', async () => {
  render(<EditorReviewCard review={{ ...review, resultFingerprint: 'other' }} />);
  click('Compare edits');
  await screen.findByRole('alert');
  expect(screen.queryByText('Approve and save')).toBeNull();
  click('Dismiss');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(approve).not.toHaveBeenCalled();
});
