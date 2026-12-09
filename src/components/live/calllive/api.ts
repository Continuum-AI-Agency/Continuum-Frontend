'use client';

// A call in progress over the Backend /api/live/calllive routes (src/lib/api/http.ts attaches the
// bearer), every answer parsed against its contracts schema. The modules a chunk places reach the
// canvas over the brand's realtime topic like any other module; these answers carry the stream.

import {
  type CallLiveChunkInput,
  type CallLiveChunkResponse,
  type CallLiveCloseResponse,
  type CallLiveStreamResponse,
  type CallLiveStreamsResponse,
  callLiveChunkResponseSchema,
  callLiveCloseResponseSchema,
  callLivePath,
  callLiveStreamResponseSchema,
  callLiveStreamsResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

export type CallLiveApi = {
  start(brandId: string, title: string, locale: 'es' | 'en'): Promise<CallLiveStreamResponse>;
  listLive(brandId: string): Promise<CallLiveStreamsResponse>;
  get(brandId: string, streamId: string): Promise<CallLiveStreamResponse>;
  chunk(streamId: string, body: CallLiveChunkInput): Promise<CallLiveChunkResponse>;
  close(brandId: string, streamId: string, locale: 'es' | 'en'): Promise<CallLiveCloseResponse>;
};

const brandQuery = (brandId: string) => `?brandId=${encodeURIComponent(brandId)}`;

export const callLiveApi: CallLiveApi = {
  start: (brandId, title, locale) =>
    request<CallLiveStreamResponse>({
      path: callLivePath('streams'),
      method: 'POST',
      body: { brandId, title, locale },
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
      // A chunk is due on screen within seconds: past this the next one goes and this one is retried.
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
};
