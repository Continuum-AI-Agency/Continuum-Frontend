import { afterEach, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UploadStrip } from './UploadStrip';

afterEach(cleanup);
test('the existing upload row offers accessible exact page choices and explains truncation', async () => {
  const choose = mock(() => {});
  render(
    <UploadStrip
      uploads={[
        {
          id: 'row',
          name: 'pages.zip',
          sizeBytes: 100,
          progress: 100,
          status: 'choosing',
          entryChoices: {
            entries: ['first.html', '日本語/second.html'],
            truncated: true,
            uploadSha256: 'a'.repeat(64),
          },
        },
      ]}
      onPause={() => {}}
      onResume={() => {}}
      onRetry={() => {}}
      onCancel={() => {}}
      onChooseEntry={choose}
    />,
  );
  const control = screen.getByRole('combobox', { name: 'HTML page for pages.zip' });
  fireEvent.click(control);
  const option = await screen.findByRole('option', { name: '日本語/second.html' });
  fireEvent.pointerEnter(option, { pointerType: 'mouse' });
  fireEvent.pointerDown(option, { pointerType: 'mouse', button: 0 });
  fireEvent.pointerUp(option, { pointerType: 'mouse', button: 0 });
  fireEvent.click(option, { detail: 1 });
  await waitFor(() => expect(choose).toHaveBeenCalledWith('row', '日本語/second.html'));
  expect(screen.getByText(/Showing the first 64 pages/)).toBeTruthy();
});
