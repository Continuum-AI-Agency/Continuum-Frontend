'use client';

import { isDocumentLayoutMimeType } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { ChatPreview, DocumentPreviewCard } from '@/components/chat/ChatPreview';
import { ChatMediaThumb, MediaPreviewCard } from '@/components/chat/media/ChatMedia';
import { mediaFromAttachment } from '@/components/chat/media/media';
import { useOpenDocumentInspector } from '@/components/documents/inspector/DocumentInspectorProvider';
import { Check, CircleAlert, FileText, RefreshCw, Spinner, X } from '@/components/icons';
import {
  AttachmentAction,
  AttachmentActions,
  Attachment as AttachmentChip,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from '@/components/ui/attachment';
import type { AgentDocumentAttachment } from '@/lib/agent-references';
import { translateControlLabel } from '@/lib/ui/controlLabels';

// 'indexing' exists because for a DOCUMENT, uploaded does not mean usable — the text
// still has to be extracted, chunked and embedded before the agent can retrieve any of
// it. Folding it into the composer's isUploading gate is what stops a send from racing
// ahead of ingest and the model silently receiving nothing.
export type ChatAttachmentStatus = 'uploading' | 'indexing' | 'ready' | 'error';

export type Attachment = {
  id: string;
  /**
   * Which pipeline this attachment went through. Set at add() time and never
   * undefined, so downstream code branches on a discriminant rather than guessing
   * from which optional fields happen to be populated.
   */
  kind: 'media' | 'document' | 'inline-text';
  assetId?: string;
  versionId?: string;
  /** Set for kind === 'document'. The agent resolves chunks from this server-side. */
  documentId?: string;
  /**
   * The composer scope a one-off document was uploaded under. The Backend resolves a turn's
   * documents by the scope sent with it, so a document from another conversation would reach the
   * model as nothing; the composer re-uploads it under the current scope instead.
   */
  uploadScope?: string;
  retention?: 'permanent' | 'ephemeral';
  expiresAt?: string;
  name: string;
  /** Media only. A document has no renderable URL and deliberately leaves this unset. */
  url?: string;
  type?: string;
  size?: string;
  status?: ChatAttachmentStatus;
  // Retained so an expired signed URL can be re-minted instead of the attachment being lost.
  storagePath?: string;
  /** Already localized application guidance from the upload hook. */
  error?: string;
  /** Pasted text carried directly with the next turn; never uploaded or indexed. */
  text?: string;
  // Retained only for retry while the composer is mounted. Removing the chip
  // deliberately does not remove the already-created Library asset.
  file?: File;
};

type AttachmentsProps = {
  files: Attachment[];
  onRemove?: (id: string) => void;
  onRetry?: (id: string) => void;
};

const CHIP_STATE = {
  uploading: 'uploading',
  indexing: 'processing',
  error: 'error',
  ready: 'done',
} as const satisfies Record<ChatAttachmentStatus, string>;

/** The composer's pending-attachment chips, shared by every agent chat. */
export function Attachments({ files, onRemove, onRetry }: AttachmentsProps) {
  const tUi = useTranslations('common');

  if (!files.length) return null;

  return (
    <AttachmentGroup>
      {files.map((file) => {
        const media = mediaFromAttachment(file);
        // An error chip shows the error glyph, never a half-uploaded preview.
        const thumb = media && media.kind !== 'file' && file.status !== 'error' ? media : null;
        const status = translateControlLabel(statusText(file, tUi), tUi);
        const detail = [file.size, status].filter(Boolean).join(' · ');

        return (
          <AttachmentChip
            key={file.id}
            size="sm"
            state={file.status ? CHIP_STATE[file.status] : 'done'}
            aria-invalid={file.status === 'error'}
            className="max-w-64"
          >
            <ChatPreview
              trigger={
                <AttachmentTrigger
                  aria-label={tUi('m_2a7e06aec8', { v0: file.name })}
                  className="rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring"
                />
              }
            >
              {thumb ? (
                <MediaPreviewCard media={thumb} detail={detail} />
              ) : (
                <DocumentPreviewCard
                  name={file.name}
                  mediaType={file.type}
                  status={detail}
                  excerpt={file.kind === 'inline-text' ? file.text : undefined}
                />
              )}
            </ChatPreview>
            <AttachmentMedia variant={thumb ? 'image' : 'icon'}>
              {thumb ? (
                <ChatMediaThumb media={thumb} className="rounded-none" />
              ) : (
                <AttachmentStatusIcon file={file} />
              )}
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>{file.name}</AttachmentTitle>
              <AttachmentDescription>{status}</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              {file.status === 'error' && onRetry ? (
                <AttachmentAction
                  type="button"
                  onClick={() => onRetry(file.id)}
                  aria-label={tUi('m_423656ea80', { v0: String(file.name) })}
                >
                  <RefreshCw aria-hidden="true" />
                </AttachmentAction>
              ) : null}
              {onRemove ? (
                <AttachmentAction
                  type="button"
                  onClick={() => onRemove(file.id)}
                  aria-label={tUi('m_a31c68e147', { v0: String(file.name) })}
                >
                  <X aria-hidden="true" />
                </AttachmentAction>
              ) : null}
            </AttachmentActions>
          </AttachmentChip>
        );
      })}
    </AttachmentGroup>
  );
}

function statusText(file: Attachment, t: ReturnType<typeof useTranslations<'common'>>): string {
  const isDocument = file.kind === 'document';

  if (file.status === 'uploading') return isDocument ? 'Uploading…' : 'Uploading to Library…';
  if (file.status === 'indexing') return 'Indexing…';
  if (file.status === 'error') return file.error ?? translateControlLabel('Upload failed', t);
  // A temporary document says so on the chip, so the 14-day life is visible at the
  // moment of sending and not only in the toast that has since disappeared.
  if (file.status === 'ready' && isDocument && file.retention === 'ephemeral') {
    return 'Temporary · 14d';
  }
  if (file.status === 'ready' && file.kind === 'inline-text') return 'Included';
  return 'In Library';
}

function AttachmentStatusIcon({ file }: { file: Attachment }) {
  if (file.status === 'uploading' || file.status === 'indexing') {
    return <Spinner className="animate-spin" aria-hidden="true" />;
  }
  if (file.status === 'error') return <CircleAlert aria-hidden="true" />;
  if (file.kind === 'document') return <FileText aria-hidden="true" />;
  return <Check aria-hidden="true" />;
}

/**
 * The documents a sent user turn carried. Without this a document attachment vanished the
 * moment the turn was sent: the transcript only ever rendered pixels (`ChatMediaGrid`).
 */
export function SentDocumentAttachments({
  documents,
}: {
  documents?: readonly AgentDocumentAttachment[];
}) {
  const uiText = useTranslations('common');
  const uiLocale = useLocale();
  const openInspector = useOpenDocumentInspector();
  if (!documents?.length) return null;

  return (
    <AttachmentGroup>
      {documents.map((document) => {
        const name = document.name ?? uiText('document_d6bd8c0');
        const status = translateControlLabel(sentDocumentText(document, uiText, uiLocale), uiText);
        const inspectable = Boolean(openInspector) && isDocumentLayoutMimeType(document.mediaType);
        return (
          <AttachmentChip key={document.documentId} size="xs" className="max-w-56">
            <AttachmentMedia>
              <FileText aria-hidden="true" />
            </AttachmentMedia>
            {/* Every sent document previews; one with a layout also opens the inspector. */}
            <ChatPreview
              trigger={
                <AttachmentTrigger
                  aria-label={
                    inspectable
                      ? uiText('inspectorOpenNamed', { name: document.name ?? '' })
                      : uiText('m_2a7e06aec8', { v0: name })
                  }
                  className="rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={
                    inspectable && openInspector
                      ? () => openInspector({ documentId: document.documentId, name })
                      : undefined
                  }
                />
              }
            >
              <DocumentPreviewCard name={name} mediaType={document.mediaType} status={status} />
            </ChatPreview>
            <AttachmentContent>
              <AttachmentTitle>{name}</AttachmentTitle>
              <AttachmentDescription>{status}</AttachmentDescription>
            </AttachmentContent>
          </AttachmentChip>
        );
      })}
    </AttachmentGroup>
  );
}

function sentDocumentText(
  document: AgentDocumentAttachment,
  t: ReturnType<typeof useTranslations<'common'>>,
  locale: string,
): string {
  if (document.retention !== 'ephemeral') return 'Document';
  const expires = document.expiresAt ? new Date(document.expiresAt) : null;
  return expires && !Number.isNaN(expires.getTime())
    ? t('m_546753456a', {
        date: expires.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
      })
    : 'Temporary';
}
