import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import type { DriveImportResult, DrivePickerSessionResponse } from '@continuum/contracts';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import * as googleDrive from '@/lib/api/googleDrive';
import type { DrivePickerLauncherProps } from './DrivePickerLauncher';
import { GoogleDriveImportButton } from './GoogleDriveImportButton';

afterEach(() => {
  cleanup();
  mock.restore();
});

test('reports busy from the click until every picked file is in, also when one fails', async () => {
  let fail: (error: Error) => void = () => {};
  spyOn(googleDrive, 'getDrivePickerSession').mockResolvedValue({} as DrivePickerSessionResponse);
  spyOn(googleDrive, 'importDriveFile').mockImplementation(
    () => new Promise<DriveImportResult>((_resolve, reject) => (fail = reject)),
  );
  const onBusyChange = mock((_busy: boolean) => undefined);
  const Picker = ({ onPicked }: DrivePickerLauncherProps) => (
    <button
      type="button"
      onClick={() => onPicked({ action: 'picked', docs: [{ id: 'f1', name: 'Guide' }] })}
    >
      Pick
    </button>
  );
  render(
    <GoogleDriveImportButton
      brandId="brand-1"
      pickerLauncher={Picker}
      onBusyChange={onBusyChange}
    />,
  );
  expect(onBusyChange).toHaveBeenLastCalledWith(false);
  fireEvent.click(screen.getByRole('button', { name: 'Import from Google Drive' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Pick' }));
  expect(onBusyChange).toHaveBeenLastCalledWith(true);
  await act(async () => fail(new Error('offline')));
  await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));
});
