// Loaded INTO the bench Backend (`bun --preload`, see env.ts) before App/Index.ts.
//
// - Egress fence: global `fetch` to any host that is not this machine answers 503 and is
//   recorded. Models, vendors, publishing providers, analytics and caches are all refused, so the
//   run is $0 and touches no customer, whatever path a request takes. (Only `fetch` is covered:
//   a client on raw node:https would go around it, and the tap reports what it saw.)
// - Image generation: the canvas run queue's own seam (`setQueuedRunDeps({ canvas })`) gets a
//   `generate` that files a deterministic PNG through the Backend's real Library registration
//   (analyze: false, so no vision model). Queue, claim, charges, filing onto the canvas, settle,
//   readyForPlacement and place all run unchanged; only the pixels are synthetic.
// - Tap (127.0.0.1:OV2_TAP_PORT, loopback only): /seed builds the bench room as the bench user,
//   /propose files the proposal through the real `proposeCreative` as the bench user (the exact
//   call an agent turn's tool makes; the model hop itself is not exercised), /calls reports what
//   the fakes and the fence recorded. Authority always comes from the user's own bearer token
//   through the same `context()` the HTTP routes use: no service-role shortcut.

import path from 'node:path';
import { BASE_NODE_COUNT, colourFor, isLoopbackUrl, solidPng } from './plan';

type Rec = Record<string, unknown>;

const backendDir = process.env.OV2_BACKEND_DIR ?? process.cwd();
const tapPort = Number(process.env.OV2_TAP_PORT);
if (!Number.isInteger(tapPort) || tapPort <= 0) throw new Error('OV2_TAP_PORT is required');
const app = (relative: string) => path.join(backendDir, 'App', relative);

// --- Egress fence ---------------------------------------------------------------------------------

const refused: { host: string; at: string }[] = [];
const realFetch = globalThis.fetch;
const fenced = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (isLoopbackUrl(raw)) return realFetch(input, init);
  let host = 'unparseable';
  try {
    host = new URL(raw).host;
  } catch {
    // recorded as unparseable
  }
  refused.push({ host, at: new Date().toISOString() });
  return new Response(JSON.stringify({ error: 'organic-v2 bench: off-box egress refused' }), {
    status: 503,
    headers: { 'content-type': 'application/json' },
  });
}) as typeof fetch;
globalThis.fetch = Object.assign(fenced, { preconnect: () => undefined });

// --- Backend modules (absolute paths: this file lives in the Frontend tree) -----------------------

const { setQueuedRunDeps } = (await import(app('ai-studio/runQueue/queue.ts'))) as {
  setQueuedRunDeps: (deps: Rec) => Rec;
};
const { headlessCanvasRunDefaults } = (await import(app('ai-studio/headless/canvasRun.ts'))) as {
  headlessCanvasRunDefaults: Rec;
};
const { registerGeneratedMediaAssetReceipt } = (await import(
  app('media/registerGeneratedAsset.ts')
)) as {
  registerGeneratedMediaAssetReceipt: (
    input: Rec,
  ) => Promise<{ assetId: string; versionId: string } | null>;
};
const { MEDIA_LIBRARY_BUCKET } = (await import(app('media/importAdCreative.ts'))) as {
  MEDIA_LIBRARY_BUCKET: string;
};
const { getMediaServiceClient } = (await import(app('media/supabase.ts'))) as {
  getMediaServiceClient: () => {
    storage: {
      from: (bucket: string) => {
        upload: (
          path: string,
          body: Uint8Array,
          options: Rec,
        ) => Promise<{ error: { message: string } | null }>;
      };
    };
  };
};
const { canvasRunRouteDefaults } = (await import(app('ai-studio/canvas/runRoutes.ts'))) as {
  canvasRunRouteDefaults: { context: (request: unknown, brandId: string) => Promise<CanvasCtx> };
};
const { createCanvasWorkspace } = (await import(app('ai-studio/canvas/rooms.ts'))) as {
  createCanvasWorkspace: (ctx: CanvasCtx, name: string) => Promise<{ roomId: string }>;
};
const { buildOntoCanvas, editCanvas } = (await import(app('ai-studio/canvas/graphOps.ts'))) as {
  buildOntoCanvas: (ctx: CanvasCtx, roomId: string, input: Rec) => Promise<{ errors: string[] }>;
  editCanvas: (ctx: CanvasCtx, roomId: string, input: Rec) => Promise<{ rejected: string[] }>;
};
const { proposeCreative } = (await import(app('organic/workspace/service.ts'))) as {
  proposeCreative: (ctx: CanvasCtx, options: Rec) => Promise<Rec>;
};
const { makeClip } = (await import(app('media/server/testClip.ts'))) as {
  makeClip: (opts: Rec) => Promise<Uint8Array>;
};

type CanvasCtx = { userId: string; brandId: string; supabase: unknown; log: (e: object) => void };

// --- The generator fake ---------------------------------------------------------------------------

const GEN_WIDTH = 1080;
const GEN_HEIGHT = 1350;
const generated: { nodeId: string; roomId: string | null; promptChars: number; at: string }[] = [];

async function storeAndRegister(input: {
  brandId: string;
  userId: string | null;
  objectPath: string;
  bytes: Uint8Array;
  mimeType: string;
  kind: 'image' | 'video';
  width: number;
  height: number;
  originRef: Rec;
}) {
  const client = getMediaServiceClient();
  const { error } = await client.storage
    .from(MEDIA_LIBRARY_BUCKET)
    .upload(input.objectPath, input.bytes, { contentType: input.mimeType, upsert: false });
  if (error) throw new Error(`bench storage upload failed: ${error.message}`);
  const receipt = await registerGeneratedMediaAssetReceipt({
    brandId: input.brandId,
    kind: input.kind,
    bucket: MEDIA_LIBRARY_BUCKET,
    storagePath: input.objectPath,
    fileName: input.objectPath.split('/').pop(),
    mimeType: input.mimeType,
    createdBy: input.userId,
    width: input.width,
    height: input.height,
    sizeBytes: input.bytes.byteLength,
    originRef: input.originRef,
    tags: ['organic-v2-bench'],
    analyze: false,
  });
  if (!receipt?.versionId) throw new Error('bench media registered without a pinned version');
  return receipt;
}

const benchGenerate = async (request: Rec) => {
  const brandId = String(request.brandId);
  const nodeId = String(request.nodeId);
  const instructions = String(request.instructions ?? '');
  generated.push({
    nodeId,
    roomId: typeof request.roomId === 'string' ? request.roomId : null,
    promptChars: instructions.length,
    at: new Date().toISOString(),
  });
  const bytes = solidPng(GEN_WIDTH, GEN_HEIGHT, colourFor(`${nodeId}:${instructions}`));
  const objectPath = `${brandId}/organic-v2-bench/generated/${nodeId}-${Date.now()}.png`;
  const receipt = await storeAndRegister({
    brandId,
    userId: typeof request.userId === 'string' ? request.userId : null,
    objectPath,
    bytes,
    mimeType: 'image/png',
    kind: 'image',
    width: GEN_WIDTH,
    height: GEN_HEIGHT,
    originRef: { bench: 'organic-v2', nodeId, roomId: request.roomId ?? null },
  });
  return {
    assetId: receipt.assetId,
    assetVersionId: receipt.versionId,
    kind: 'image' as const,
    bucket: MEDIA_LIBRARY_BUCKET,
    storagePath: objectPath,
    fileName: objectPath.split('/').pop() ?? 'bench.png',
    mimeType: 'image/png',
    sizeBytes: bytes.byteLength,
    width: GEN_WIDTH,
    height: GEN_HEIGHT,
    model: typeof request.model === 'string' ? request.model : 'organic-v2-bench',
    generator: request.generator,
  };
};

setQueuedRunDeps({ canvas: { ...headlessCanvasRunDefaults, generate: benchGenerate } });

// --- Tap ------------------------------------------------------------------------------------------

const proposals: { sessionId: string; ok: boolean; at: string }[] = [];

async function userCtx(token: unknown, brandId: unknown): Promise<CanvasCtx> {
  if (typeof token !== 'string' || token.length < 20 || typeof brandId !== 'string') {
    throw Object.assign(new Error('token and brandId are required'), { statusCode: 400 });
  }
  // The same context() the canvas-run and workspace routes build: verified token, brand access,
  // operator role for a POST. A request-shaped object carries only the bearer.
  return canvasRunRouteDefaults.context(
    { method: 'POST', headers: { authorization: `Bearer ${token}` } },
    brandId,
  );
}

/** The 29-node base room: a selected direction, briefs, channel notes, Library media, an editor. */
function baseGraph() {
  const days = Array.from({ length: 7 }, (_, i) => ({
    ref: `brief_dia${i + 1}`,
    type: 'string',
    data: { value: `Brief del día ${i + 1}: un objeto cotidiano con luz natural.` },
  }));
  const channels = ['instagram', 'facebook', 'tiktok'].map((platform) => ({
    ref: `nota_${platform}`,
    type: 'string',
    data: { value: `Notas de canal para ${platform}.` },
  }));
  const images = ['marca', 'producto', 'escena1', 'escena2', 'escena3', 'escena4'].map((name) => ({
    ref: `img_${name}`,
    type: 'image',
    data: {},
  }));
  const notes = Array.from({ length: 10 }, (_, i) => ({
    ref: `nota_campana${i + 1}`,
    type: 'note',
    data: { content: `Nota de campaña ${i + 1}` },
  }));
  const nodes = [
    {
      ref: 'direccion',
      type: 'string',
      data: { value: 'Dirección elegida: cercanía, luz cálida, sin texto en imagen.' },
    },
    ...days,
    ...channels,
    ...images,
    { ref: 'clip_base', type: 'video', data: {} },
    { ref: 'editor_video', type: 'timelineEditor', data: {} },
    ...notes,
  ];
  if (nodes.length !== BASE_NODE_COUNT) {
    throw new Error(`base graph has ${nodes.length} nodes, expected ${BASE_NODE_COUNT}`);
  }
  return { nodes, connections: [{ from_ref: 'clip_base', to_ref: 'editor_video' }] };
}

async function seed(body: Rec) {
  const ctx = await userCtx(body.token, body.brandId);
  const roomName = String(body.roomName ?? '').slice(0, 80);
  if (!roomName) throw Object.assign(new Error('roomName is required'), { statusCode: 400 });
  const { roomId } = await createCanvasWorkspace(ctx, roomName);
  const graph = baseGraph();
  const built = await buildOntoCanvas(ctx, roomId, { ...graph, failOnError: true });
  if (built.errors.length) throw new Error(`base build: ${built.errors.join('; ')}`);

  const attachments: { id: string; asset_id: string; version_id: string }[] = [];
  for (const node of graph.nodes.filter((n) => n.type === 'image')) {
    const receipt = await storeAndRegister({
      brandId: ctx.brandId,
      userId: ctx.userId,
      objectPath: `${ctx.brandId}/organic-v2-bench/seed/${node.ref}.png`,
      bytes: solidPng(1080, 1080, colourFor(node.ref)),
      mimeType: 'image/png',
      kind: 'image',
      width: 1080,
      height: 1080,
      originRef: { bench: 'organic-v2', seed: node.ref },
    });
    attachments.push({ id: node.ref, asset_id: receipt.assetId, version_id: receipt.versionId });
  }
  const clip = await makeClip({ rgb: [40, 120, 200], seconds: 2, audio: false });
  const clipReceipt = await storeAndRegister({
    brandId: ctx.brandId,
    userId: ctx.userId,
    objectPath: `${ctx.brandId}/organic-v2-bench/seed/clip_base.mp4`,
    bytes: clip,
    mimeType: 'video/mp4',
    kind: 'video',
    width: 640,
    height: 360,
    originRef: { bench: 'organic-v2', seed: 'clip_base' },
  });
  attachments.push({
    id: 'clip_base',
    asset_id: clipReceipt.assetId,
    version_id: clipReceipt.versionId,
  });
  const edited = await editCanvas(ctx, roomId, {
    ops: attachments.map((a) => ({ op: 'attach_library_asset', ...a })),
    failOnError: true,
  });
  if (edited.rejected.length) throw new Error(`attach: ${edited.rejected.join('; ')}`);
  return { roomId, nodeIds: graph.nodes.map((n) => n.ref), assetIds: attachments };
}

async function propose(body: Rec) {
  const ctx = await userCtx(body.token, body.brandId);
  const input = body.input as Rec | undefined;
  if (!input || typeof body.sessionId !== 'string' || typeof body.roomId !== 'string') {
    throw Object.assign(new Error('sessionId, roomId and input are required'), {
      statusCode: 400,
    });
  }
  try {
    const proposal = await proposeCreative(ctx, {
      sessionId: body.sessionId,
      roomId: body.roomId,
      title: input.title,
      nodes: input.nodes,
      connections: input.connections,
      placements: input.placements,
    });
    proposals.push({ sessionId: body.sessionId, ok: true, at: new Date().toISOString() });
    return { id: proposal.id, revision: proposal.revision, status: proposal.status };
  } catch (error) {
    proposals.push({ sessionId: body.sessionId, ok: false, at: new Date().toISOString() });
    throw error;
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

Bun.serve({
  hostname: '127.0.0.1',
  port: tapPort,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    try {
      if (request.method === 'GET' && pathname === '/health') return json(200, { ok: true });
      if (request.method === 'GET' && pathname === '/calls') {
        return json(200, { generated, refused, proposals });
      }
      if (request.method === 'POST' && pathname === '/seed') {
        return json(200, await seed((await request.json()) as Rec));
      }
      if (request.method === 'POST' && pathname === '/propose') {
        return json(200, await propose((await request.json()) as Rec));
      }
      return json(404, { error: 'not found' });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode ?? 500;
      // The message only: never the request body, which carries the bearer.
      return json(status, { error: error instanceof Error ? error.message : 'failed' });
    }
  },
});
