import { type OmniGenRequest, omniGenStreamFrameSchema } from '@continuum/contracts';
import type { useTranslations } from 'next-intl';
import { getApiUrl } from '@/lib/api/config';
import { authedSseHeaders } from '@/lib/api/sseHeaders';
import {
  notifyPaymentRequiredResponse,
  notifyStreamPaymentRequired,
} from '@/lib/billing/paymentRequired';
import { readServerSentEvents } from '@/lib/sse/readServerSentEvents';
import type { BackendChatImageRequestPayload } from '@/lib/types/chatImage';
import type { EnrichPromptPayload } from '../types/execution';
import { generationErrorCopy } from './generationErrorCopy';

/**
 * Node-local assists: one Backend call that rewrites ONE node's own field — a prompt box's
 * text, a design reference's specimen plate, an Omni clip's next edit. None of them is a
 * canvas run: nothing upstream or downstream executes, and a run never calls them. Every
 * canvas run executes on the server (useCanvasRun).
 */

/** Why an assist came back empty. A billing refusal already showed its own toast. */
export type AssistFailure = { ok: false; error: string; billingRefused: boolean };

/** The node's own translator: the failure line it sets is shown in the node. */
type StudioText = ReturnType<typeof useTranslations<'studio'>>;

type Opened = { ok: true; reader: ReadableStreamDefaultReader<Uint8Array> } | AssistFailure;

async function openStream(path: string, body: unknown, translate?: StudioText): Promise<Opened> {
  const response = await fetch(getApiUrl(path), {
    method: 'POST',
    headers: await authedSseHeaders(),
    body: JSON.stringify(body),
  });
  if (response.ok && response.body) return { ok: true, reader: response.body.getReader() };
  const refusal = await notifyPaymentRequiredResponse(response);
  if (refusal) {
    return {
      ok: false,
      error: generationErrorCopy(refusal.error, undefined, translate).title,
      billingRefused: true,
    };
  }
  const text = await response.text();
  return {
    ok: false,
    error:
      text.slice(0, 200) ||
      (translate
        ? translate('assistRequestFailed', { status: response.status })
        : `Request failed (${response.status})`),
    billingRefused: false,
  };
}

const parseJson = (data: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(data.trimStart());
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/** Stream errors carry the Backend's code; a billing one has its own toast already. */
function streamFailure(frame: Record<string, unknown>, fallback: string): AssistFailure {
  return {
    ok: false,
    error: text(frame.message) ?? fallback,
    billingRefused: notifyStreamPaymentRequired(frame.code) !== null,
  };
}

/** Rewrite a prompt box through the Backend PromptEnrichmentService, as it streams. */
export async function enrichPrompt(
  payload: EnrichPromptPayload,
  onText: (textSoFar: string) => void,
  translate?: StudioText,
): Promise<{ ok: true; text: string } | AssistFailure> {
  const opened = await openStream('/api/ai-studio/enrich', payload, translate);
  if (!opened.ok) return opened;
  let written = '';
  let failure: AssistFailure | null = null;
  await readServerSentEvents({
    reader: opened.reader,
    onEvent: (event, data) => {
      const frame = parseJson(data);
      if (!frame) return;
      if (event === 'text' || event === 'message' || event === 'delta') {
        const delta = text(frame.delta) ?? text(frame.text);
        if (!delta) return;
        written += delta;
        onText(written);
      } else if (event === 'error') {
        failure = streamFailure(
          frame,
          translate ? translate('enrich_prompt_failed_7c9fc9b4') : 'Prompt enrichment failed',
        );
      }
    },
  });
  if (failure) return failure;
  return written
    ? { ok: true, text: written }
    : {
        ok: false,
        error: translate ? translate('assistEnrichEmpty') : 'Enrichment returned no text',
        billingRefused: false,
      };
}

export type GeneratedImage = { ok: true; url: string; mimeType: string; assetId?: string };

/** One image from the AI Studio image route: the stored URL, or inline bytes on its fallback. */
export async function generateImage(
  payload: BackendChatImageRequestPayload,
  translate?: StudioText,
): Promise<GeneratedImage | AssistFailure> {
  const opened = await openStream('/ai-studio/generate', payload, translate);
  if (!opened.ok) return opened;
  let url: string | undefined;
  let mimeType = 'image/png';
  let assetId: string | undefined;
  let failure: AssistFailure | null = null;
  await readServerSentEvents({
    reader: opened.reader,
    onEvent: (event, data) => {
      const frame = parseJson(data);
      if (!frame) return;
      if (event === 'image' && frame.thought !== true) {
        mimeType = text(frame.mime_type) ?? mimeType;
        const stored = text(frame.signed_url) ?? text(frame.signedUrl) ?? text(frame.url);
        const inline = text(frame.data_url) ?? text(frame.base64) ?? text(frame.bytes);
        url =
          stored ??
          (inline?.startsWith('data:') ? inline : inline && `data:${mimeType};base64,${inline}`);
        assetId = text(frame.asset_id) ?? assetId;
      } else if (event === 'complete') {
        assetId = text(frame.asset_id) ?? assetId;
      } else if (event === 'error') {
        failure = streamFailure(
          frame,
          translate ? translate('generationFailedTitle') : 'Image generation failed',
        );
      }
    },
  });
  if (failure) return failure;
  if (!url) {
    return {
      ok: false,
      error: translate ? translate('generationEmptyTitle') : 'No image came back',
      billingRefused: false,
    };
  }
  return { ok: true, url, mimeType, ...(assetId ? { assetId } : {}) };
}

export type OmniEdit = {
  ok: true;
  interactionId?: string;
  video: { url: string; storagePath: string; bucket: string };
};

/** One Gemini Omni edit turn on a clip, threaded by the interaction id the node keeps. */
export async function omniEditTurn(
  payload: OmniGenRequest,
  translate?: StudioText,
): Promise<OmniEdit | AssistFailure> {
  const opened = await openStream('/ai-studio/generate-video-omni', payload, translate);
  if (!opened.ok) return opened;
  let interactionId: string | undefined;
  let video: OmniEdit['video'] | undefined;
  let failure: AssistFailure | null = null;
  await readServerSentEvents({
    reader: opened.reader,
    onEvent: (event, data) => {
      const raw = parseJson(data);
      const parsed = omniGenStreamFrameSchema.safeParse({ type: event, data: raw });
      if (!parsed.success) return;
      const frame = parsed.data;
      if (frame.type === 'interaction') interactionId = frame.data.interactionId;
      else if (frame.type === 'video') {
        video = {
          url: frame.data.signedUrl,
          storagePath: frame.data.storagePath,
          bucket: frame.data.bucket,
        };
        interactionId ??= frame.data.interactionId;
      } else if (frame.type === 'error') {
        failure = streamFailure(
          frame.data,
          translate ? translate('omni_generation_failed_0c757f6c') : 'Omni edit failed',
        );
      }
    },
  });
  if (failure) return failure;
  if (!video) {
    return {
      ok: false,
      error: translate ? translate('assistOmniEmpty') : 'No video returned from Omni',
      billingRefused: false,
    };
  }
  return { ok: true, ...(interactionId ? { interactionId } : {}), video };
}
