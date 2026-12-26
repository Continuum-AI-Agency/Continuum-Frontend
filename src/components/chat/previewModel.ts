// What a chat preview says about a link, a document or a piece of media, as plain data. The
// cards in ChatPreview.tsx only lay this out, so every surface (Organic, Jaina, Live) describes
// the same thing the same way and the rules are testable without a DOM.

/** What a tap on a preview trigger does: the first touch tap previews, everything else acts. */
export type TapIntent = 'preview' | 'activate';

/**
 * A mouse previews on hover and a keyboard on focus; a finger has neither, so its first tap
 * opens the preview instead of navigating away from a link the reader could not inspect. A
 * second tap on the open preview, or any mouse or keyboard press, is the trigger's own action.
 */
export function tapIntent(pointerType: string | null | undefined, open: boolean): TapIntent {
  return pointerType === 'touch' && !open ? 'preview' : 'activate';
}

export type SourceDescription = {
  /** The site, without a leading `www.`. */
  host: string;
  /** Path, query and fragment, or '' for a site root. */
  rest: string;
  /** False for plain http: the preview says so before the reader leaves. */
  secure: boolean;
};

/** A link worth previewing, or null when the text is not an http(s) URL. */
export function describeSource(href: string): SourceDescription | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^www\./i, '');
  if (!host) return null;
  const rest = `${url.pathname === '/' ? '' : url.pathname}${url.search}${url.hash}`;
  return { host, rest, secure: url.protocol === 'https:' };
}

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.ms-powerpoint': 'PPT',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'text/csv': 'CSV',
  'text/markdown': 'MD',
  'text/plain': 'TXT',
  'application/json': 'JSON',
};

/**
 * A short format label ("PDF", "DOCX") from the MIME type, else from the file's extension
 * (browsers report an empty MIME for .md), else null rather than a guess.
 */
export function documentFormatLabel(
  mediaType?: string | null,
  name?: string | null,
): string | null {
  const known = mediaType ? DOCUMENT_TYPE_LABELS[mediaType.toLowerCase()] : undefined;
  if (known) return known;
  const extension = name?.match(/\.([a-z0-9]{1,5})$/i)?.[1];
  return extension ? extension.toUpperCase() : null;
}
