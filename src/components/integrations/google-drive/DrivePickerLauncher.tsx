'use client';

import {
  DRIVE_IMPORT_MAX_FILES,
  DRIVE_IMPORT_MIME_TYPES,
  type DrivePickerSessionResponse,
} from '@continuum/contracts';
import { DrivePicker, DrivePickerDocsView } from '@googleworkspace/drive-picker-react';

// Google's Picker, run on the short-lived drive.file token the Backend minted. Mounting it opens
// the Picker; the parent unmounts it once the user picks or cancels. Loaded only on demand
// (next/dynamic, no SSR): the element registers custom elements and loads Google's scripts.

const MIME_TYPES = DRIVE_IMPORT_MIME_TYPES.join(',');

export type DrivePickerLauncherProps = {
  session: DrivePickerSessionResponse;
  locale: string;
  onPicked: (detail: unknown) => void;
  onCanceled: () => void;
  onError: () => void;
};

export default function DrivePickerLauncher({
  session,
  locale,
  onPicked,
  onCanceled,
  onError,
}: DrivePickerLauncherProps) {
  return (
    <DrivePicker
      app-id={session.appId}
      developer-key={session.developerKey}
      oauth-token={session.accessToken}
      locale={locale}
      multiselect
      max-items={DRIVE_IMPORT_MAX_FILES}
      onPicked={(event) => onPicked(event.detail)}
      onCanceled={() => onCanceled()}
      onOauthError={() => onError()}
    >
      {/* Thumbnails are not granted under drive.file, so the list view reads best. */}
      <DrivePickerDocsView mime-types={MIME_TYPES} mode="LIST" include-folders="true" />
      <DrivePickerDocsView
        mime-types={MIME_TYPES}
        mode="LIST"
        include-folders="true"
        enable-drives="true"
      />
    </DrivePicker>
  );
}
