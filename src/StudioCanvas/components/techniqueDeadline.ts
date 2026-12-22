import { LocalizedUiError } from '@/i18n/errors';

// Bound the wait in both technique dialogs (Airtable #282). The insert can still
// settle after this deadline, so the localized message warns against retrying blindly.
export const TECHNIQUE_SAVE_TIMEOUT_MS = 30_000;

export async function withTechniqueSaveDeadline<T>(
  work: Promise<T>,
  ms: number,
  timedOutMessage: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LocalizedUiError(timedOutMessage)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
