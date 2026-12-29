'use client';

// A call in progress over the Backend /api/live/calllive routes (src/lib/api/http.ts attaches the
// bearer), every answer parsed against its contracts schema: the stream and its chunks, the grey
// cards Live proposes and the buttons on them (the first tap wins), the close's tasks, and the
// board kept for the next call. Card, stream and board rows also reach the page over the brand's
// realtime topic (src/lib/live/realtime.ts re-reads these queries); the cards poll as a fallback.

import {
  type CallBoardKeepInput,
  type CallBoardKeepResponse,
  type CallBoardRefreshResponse,
  type CallBoardResponse,
  type CallBoardsResponse,
  type CallCardApproveAllResponse,
  type CallCardApproveResponse,
  type CallCardResponse,
  type CallCardsResponse,
  type CallApproveVia,
  type CallLiveChunkInput,
  type CallLiveChunkResponse,
  type CallLiveCloseResponse,
  type CallLiveStreamResponse,
  type CallLiveStreamsResponse,
  type CallTasksInput,
  type CallTasksResponse,
  type CallTranscriptResponse,
  callBoardKeepResponseSchema,
  callBoardRefreshResponseSchema,
  callBoardResponseSchema,
  callBoardsResponseSchema,
  callCardApproveAllResponseSchema,
  callCardApproveResponseSchema,
  callCardPath,
  callCardResponseSchema,
  callCardsResponseSchema,
  callLiveChunkResponseSchema,
  callLiveCloseResponseSchema,
  callLivePath,
  callLiveStreamResponseSchema,
  callLiveStreamsResponseSchema,
  callTasksResponseSchema,
  callTranscriptResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

export type CallCardButton = 'discard' | 'undo' | 'retry' | 'remove';
type Locale = 'es' | 'en';

export type CallLiveApi = {
  start(
    brandId: string,
    title: string,
    locale: Locale,
    canvasId?: string | null,
  ): Promise<CallLiveStreamResponse>;
  listLive(brandId: string): Promise<CallLiveStreamsResponse>;
  get(brandId: string, streamId: string): Promise<CallLiveStreamResponse>;
  chunk(streamId: string, body: CallLiveChunkInput): Promise<CallLiveChunkResponse>;
  close(brandId: string, streamId: string, locale: Locale): Promise<CallLiveCloseResponse>;
  cards(brandId: string, streamId: string): Promise<CallCardsResponse>;
  approve(
    brandId: string,
    streamId: string,
    cardId: string,
    via: CallApproveVia,
    locale: Locale,
  ): Promise<CallCardApproveResponse>;
  approveAll(
    brandId: string,
    streamId: string,
    via: CallApproveVia,
    locale: Locale,
  ): Promise<CallCardApproveAllResponse>;
  press(
    button: CallCardButton,
    brandId: string,
    streamId: string,
    cardId: string,
    locale: Locale,
  ): Promise<CallCardResponse>;
  tasks(streamId: string, body: CallTasksInput): Promise<CallTasksResponse>;
  keep(streamId: string, body: CallBoardKeepInput): Promise<CallBoardKeepResponse>;
  boards(brandId: string): Promise<CallBoardsResponse>;
  board(brandId: string, canvasId: string): Promise<CallBoardResponse>;
  /** "Actualizar" (every module) or "Volver a leer" on one module (`moduleId`). */
  refresh(
    brandId: string,
    canvasId: string,
    locale: Locale,
    moduleId?: string,
  ): Promise<CallBoardRefreshResponse>;
  /** "Ver la transcripción": the call's stored transcript, or `gone` past the retention setting. */
  transcript(brandId: string, streamId: string): Promise<CallTranscriptResponse>;
};

const brandQuery = (brandId: string) => `?brandId=${encodeURIComponent(brandId)}`;

export const callLiveApi: CallLiveApi = {
  start: (brandId, title, locale, canvasId) =>
    request<CallLiveStreamResponse>({
      path: callLivePath('streams'),
      method: 'POST',
      body: { brandId, title, locale, ...(canvasId ? { canvasId } : {}) },
      schema: callLiveStreamResponseSchema,
    }),
  listLive: (brandId) =>
    request<CallLiveStreamsResponse>({
      path: `${callLivePath('streams')}${brandQuery(brandId)}`,
      schema: callLiveStreamsResponseSchema,
    }),
  get: (brandId, streamId) =>
    request<CallLiveStreamResponse>({
      path: `${callLivePath('stream', streamId)}${brandQuery(brandId)}`,
      schema: callLiveStreamResponseSchema,
    }),
  chunk: (streamId, body) =>
    request<CallLiveChunkResponse>({
      path: callLivePath('chunks', streamId),
      method: 'POST',
      body,
      schema: callLiveChunkResponseSchema,
      // A phrase is due on the board within seconds: past this the next one goes and this one is retried.
      timeoutMs: 15_000,
    }),
  close: (brandId, streamId, locale) =>
    request<CallLiveCloseResponse>({
      path: callLivePath('close', streamId),
      method: 'POST',
      body: { brandId, locale },
      schema: callLiveCloseResponseSchema,
      // The review reads the whole call once with the content model.
      timeoutMs: 120_000,
    }),
  cards: (brandId, streamId) =>
    request<CallCardsResponse>({
      path: `${callCardPath('cards', { id: streamId })}${brandQuery(brandId)}`,
      schema: callCardsResponseSchema,
    }),
  approve: (brandId, streamId, cardId, via, locale) =>
    request<CallCardApproveResponse>({
      path: callCardPath('approve', { id: streamId, cardId }),
      method: 'POST',
      body: { brandId, via, locale },
      schema: callCardApproveResponseSchema,
      // A change on Meta answers once Meta read it back.
      timeoutMs: 60_000,
    }),
  approveAll: (brandId, streamId, via, locale) =>
    request<CallCardApproveAllResponse>({
      path: callCardPath('approveAll', { id: streamId }),
      method: 'POST',
      body: { brandId, via, locale },
      schema: callCardApproveAllResponseSchema,
      timeoutMs: 60_000,
    }),
  press: (button, brandId, streamId, cardId, locale) =>
    request<CallCardResponse>({
      path: callCardPath(button, { id: streamId, cardId }),
      method: 'POST',
      body: { brandId, locale },
      schema: callCardResponseSchema,
      timeoutMs: 60_000,
    }),
  tasks: (streamId, body) =>
    request<CallTasksResponse>({
      path: callCardPath('tasks', { id: streamId }),
      method: 'POST',
      body,
      schema: callTasksResponseSchema,
      timeoutMs: 30_000,
    }),
  keep: (streamId, body) =>
    request<CallBoardKeepResponse>({
      path: callCardPath('keep', { id: streamId }),
      method: 'POST',
      body,
      schema: callBoardKeepResponseSchema,
    }),
  boards: (brandId) =>
    request<CallBoardsResponse>({
      path: `${callCardPath('boards')}${brandQuery(brandId)}`,
      schema: callBoardsResponseSchema,
    }),
  board: (brandId, canvasId) =>
    request<CallBoardResponse>({
      path: `${callCardPath('board', { canvasId })}${brandQuery(brandId)}`,
      schema: callBoardResponseSchema,
    }),
  refresh: (brandId, canvasId, locale, moduleId) =>
    request<CallBoardRefreshResponse>({
      path: callCardPath('refresh', { canvasId }),
      method: 'POST',
      body: { brandId, locale, ...(moduleId ? { moduleId } : {}) },
      schema: callBoardRefreshResponseSchema,
      timeoutMs: 60_000,
    }),
  transcript: (brandId, streamId) =>
    request<CallTranscriptResponse>({
      path: `${callCardPath('transcript', { id: streamId })}${brandQuery(brandId)}`,
      schema: callTranscriptResponseSchema,
    }),
};

/** The React Query keys of a brand's calls; realtime re-reads `all` on a card, stream or board row. */
export const callLiveQueryKeys = {
  all: (brandId: string) => ['live', 'calllive', brandId] as const,
  streams: (brandId: string) => ['live', 'calllive', brandId, 'streams'] as const,
  cards: (brandId: string, streamId: string) =>
    ['live', 'calllive', brandId, 'cards', streamId] as const,
  boards: (brandId: string) => ['live', 'calllive', brandId, 'boards'] as const,
  board: (brandId: string, canvasId: string) =>
    ['live', 'calllive', brandId, 'board', canvasId] as const,
  transcript: (brandId: string, streamId: string) =>
    ['live', 'calllive', brandId, 'transcript', streamId] as const,
};
