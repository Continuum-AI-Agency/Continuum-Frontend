/**
 * ai-studio:image:bench — the Canvas V2 image proof (docs/organic-canvas-image-proof.md).
 *
 * Replaces the V1 bench that drove the removed browser payload builder into the direct generate
 * route. On V2 every image comes from a server run of a SAVED room, so this bench drives exactly
 * what the canvas does, against the loopback proof server
 * (Continuum-Backend/scripts/ai-studio-image-bench-server.ts) and the local Supabase stack:
 *
 *   1. As the run's own freshly minted owner and brand: create a room (create_canvas_workspace)
 *      and save it the way the canvas autosave does (canvas_sessions, serializeWorkflowSnapshot):
 *      a Spanish campaign brief and three 512px 1:1 nano-banana-2 product shots of one product.
 *   2. Read the saved row back: the confirmed revision holds the reviewed nodes.
 *   3. Quote through the real run route: the three shots priced, one attempt, under 30 credits,
 *      and a single-use token bound to this room, revision, node set and price.
 *   4. Write the quote manifest (scope digest, prices, prompts) to RUN_DIR. By default the run
 *      stops here and proves, for free, that a start without the token and a start after the room
 *      changed are both quoted back and queue nothing; then it prices other model and size
 *      variants as quotes only.
 *   5. Only with CANVAS_IMAGE_V2_APPROVE=<digest> and CANVAS_IMAGE_V2_MAX_CREDITS=<n<=30> set
 *      here AND on the server: confirm with the token, once. Then assert the queue row (approval,
 *      node events, produced_by, cost), the Library versions, the room's filed outputs, the
 *      server's egress and generation ledgers (one inference call per node, no retry), and the
 *      pixels: decoded by the server, downloaded here, hashes equal, size, shape, not flat, three
 *      different images. The files are kept in RUN_DIR for a person to look at.
 *
 * Reference mode (`-- --reference <absolute path>`, the same file the server was started with):
 * the server files the file as the brand's own Library asset; the room shows it as a visible,
 * product-typed image node wired into a hero, an overhead and an outdoor shot whose prompts name
 * the reference instead of describing the product again. The approved digest also covers the
 * wires, the pinned version and the stored bytes' sha256; the default run also proves, for free,
 * that unwiring one shot changes the digest and stales the token. Approved, it also asserts each
 * generation carried exactly the filed reference, each inference request carried its bytes, the
 * reference node is untouched and no output is a copy of it.
 *
 * `--json` prints only the Recorder envelope (one JSON line) on stdout; without it each step is
 * also printed as it is graded. Any other argument, or a flag given twice, refuses the run.
 *
 * Nothing here retries a start. Nothing is cleaned up. No credential reaches evidence.
 *
 * Run (after bun run supabase:start && supabase:hydrate && supabase:env:local):
 *   RUN_DIR=/abs/dir bun run ai-studio:image:bench:server      (Continuum-Backend)
 *   RUN_DIR=/abs/dir bun run ai-studio:image:bench             (monorepo root)
 * The reference runbook is in docs/organic-canvas-image-proof.md.
 */
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CANVAS_RUNS_ROUTE,
  canvasRunHistoryResponseSchema,
  canvasRunStartResponseSchema,
  coerceImageSize,
  createNodeData,
} from '@continuum/contracts';
import { createClient } from '@supabase/supabase-js';
import type { StudioNode } from '../src/StudioCanvas/types';
import { serializeWorkflowSnapshot } from '../src/StudioCanvas/utils/workflowSerialization';
import { createBenchRecorder } from './support/benchRecorder';
import {
  APPROVE_ENV,
  confirmRefusal,
  decodeDimensions,
  fileExtension,
  HARD_CAP_CREDITS,
  MAX_CREDITS_ENV,
  offMachine,
  PROOF_SHOTS,
  type ProducedBy,
  type ProofShot,
  parseBenchArgs,
  pixelChecks,
  proofGraph,
  type QuotedResponse,
  quoteChecks,
  REFERENCE_NODE_ID,
  REFERENCE_SHOTS,
  referenceEvidenceChecks,
  referenceFileRefusal,
  referencePairing,
  referenceProofGraph,
  referenceUnchangedCheck,
  roomReceiptChecks,
  type SavedEdge,
  type SavedNode,
  type ServerReference,
  type ServerSession,
  SHOT_IDS,
  savedReferenceChecks,
  savedShotChecks,
  type Verdict,
} from './support/canvas-image-v2/proof';

const BENCH = 'ai-studio:image';
const API = (
  process.env.CANVAS_IMAGE_V2_API ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://127.0.0.1:4000'
).replace(/\/$/, '');
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const RUN_DIR = process.env.RUN_DIR;
/** The shared local fixture brand: an isolated proof must never land on it. */
const SHARED_FIXTURE_BRAND = '00000000-0000-4000-8000-0000000000b2';
const START_TIMEOUT_MS = 12 * 60_000;
const RUN_DEADLINE_MS = 12 * 60_000;
const EVIDENCE_CAP_BYTES = 16 * 1024 * 1024;

const ARGS = parseBenchArgs(process.argv.slice(2));
/** `--json`: stdout carries only the Recorder envelope, one line, for the factory runner. */
const JSON_ONLY = process.argv.slice(2).includes('--json');
const say = (line: string) => {
  if (!JSON_ONLY) console.log(line);
};

const notes: string[] = [];
const rec = createBenchRecorder(BENCH, notes);
const check = (name: string, ok: boolean, detail = ''): boolean => {
  rec.record(name, ok ? 'PASS' : 'FAIL', detail || undefined);
  say(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  return ok;
};
const checkAll = (verdicts: readonly Verdict[]): boolean =>
  verdicts.map((entry) => check(entry.name, entry.ok, entry.detail)).every(Boolean);
const skip = (name: string, why: string) => {
  rec.record(name, 'SKIP', why);
  say(`  SKIP  ${name} — ${why}`);
};
const note = (message: string) => {
  notes.push(message);
  say(`  ·     ${message}`);
};
function finish(): never {
  rec.print();
  process.exit(rec.failed() ? 1 : 0);
}

type Rec = Record<string, unknown>;

// ─── Evidence: one directory, a byte cap, no credential ──────────────────────────────────────

const SECRET_KEY =
  /token|secret|password|authorization|apikey|api_key|anon_key|service_role|email|signed_?url|cookie/i;
const redact = (key: string, value: unknown): unknown => {
  if (SECRET_KEY.test(key) && typeof value === 'string') return '[redacted]';
  if (typeof value === 'string' && /^eyJ[\w-]+\.[\w-]+\./.test(value)) return '[redacted-jwt]';
  return value;
};
let evidenceDir = '';
let evidenceBytes = 0;
function keep(name: string, value: unknown | Uint8Array): void {
  if (!evidenceDir) return;
  const body = value instanceof Uint8Array ? value : JSON.stringify(value, redact, 2);
  const size = typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength;
  if (evidenceBytes + size > EVIDENCE_CAP_BYTES) {
    note(`evidence cap reached: ${name} (${size} bytes) not written`);
    return;
  }
  writeFileSync(join(evidenceDir, value instanceof Uint8Array ? name : `${name}.json`), body);
  evidenceBytes += size;
}

// ─── HTTP to the proof server ─────────────────────────────────────────────────────────────────

let ownerToken = '';
async function api(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {},
): Promise<{ status: number; json: Rec }> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(ownerToken ? { Authorization: `Bearer ${ownerToken}` } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(init.timeoutMs ?? 60_000),
  });
  const text = await res.text();
  let json: Rec = {};
  try {
    json = text ? (JSON.parse(text) as Rec) : {};
  } catch {
    json = { body: text.slice(0, 300) };
  }
  return { status: res.status, json };
}

async function startRun(body: Rec, timeoutMs?: number) {
  const reply = await api(CANVAS_RUNS_ROUTE, { method: 'POST', body, timeoutMs });
  const parsed = canvasRunStartResponseSchema.safeParse(reply.json);
  return { http: reply.status, parsed: parsed.success ? parsed.data : null, raw: reply.json };
}

// ─── The room, saved the way the canvas saves it ──────────────────────────────────────────────

type Db = ReturnType<typeof createClient>;

async function saveRoom(
  db: Db,
  brandId: string,
  roomId: string,
  userId: string,
  nodes: SavedNode[],
  expectedRevision: number | null,
  edges: SavedEdge[] = [],
): Promise<number> {
  const serialized = serializeWorkflowSnapshot(
    nodes as unknown as StudioNode[],
    edges as unknown as Parameters<typeof serializeWorkflowSnapshot>[1],
    'smoothstep',
  );
  const payload = {
    brand_profile_id: brandId,
    room_id: roomId,
    nodes: serialized.nodes,
    edges: serialized.edges,
    deleted_node_ids: [],
    deleted_edge_ids: [],
    editor_session_id: crypto.randomUUID(),
    editor_user_id: userId,
  };
  const table = db.schema('brand_profiles').from('canvas_sessions');
  const result =
    expectedRevision === null
      ? await table.insert(payload).select('revision').maybeSingle()
      : await table
          .update(payload)
          .eq('brand_profile_id', brandId)
          .eq('room_id', roomId)
          .eq('revision', expectedRevision)
          .select('revision')
          .maybeSingle();
  if (result.error) throw new Error(`canvas save failed: ${result.error.message}`);
  const revision = Number((result.data as Rec | null)?.revision);
  if (!Number.isFinite(revision)) throw new Error('canvas save matched no row (revision moved)');
  return revision;
}

async function readRoom(db: Db, brandId: string, roomId: string) {
  const { data, error } = await db
    .schema('brand_profiles')
    .from('canvas_sessions')
    .select('revision, nodes, edges')
    .eq('brand_profile_id', brandId)
    .eq('room_id', roomId)
    .maybeSingle();
  if (error) throw new Error(`canvas read failed: ${error.message}`);
  const row = (data ?? {}) as Rec;
  return {
    revision: row.revision === undefined ? null : Number(row.revision),
    nodes: (row.nodes ?? []) as SavedNode[],
    edges: (row.edges ?? []) as SavedEdge[],
  };
}

async function runHistory(brandId: string, roomId: string): Promise<number | null> {
  const query = new URLSearchParams({ brandProfileId: brandId, roomId });
  const reply = await api(`${CANVAS_RUNS_ROUTE}?${query.toString()}`);
  const parsed = canvasRunHistoryResponseSchema.safeParse(reply.json);
  return parsed.success ? parsed.data.runs.length : null;
}

// ─── The proof ────────────────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  say('── ai-studio:image — Canvas V2 saved-room image proof ──');

  // 0. Preflight: an absolute RUN_DIR, loopback only, and the proof server (never a real API).
  if (!RUN_DIR?.startsWith('/')) {
    check('preflight: RUN_DIR is an absolute evidence directory', false, String(RUN_DIR));
    finish();
  }
  if (ARGS.mode === 'refused') {
    check(
      'preflight: the only arguments are --reference <absolute path> and --json',
      false,
      ARGS.reason,
    );
    finish();
  }
  let localReference: { path: string; sha256: string } | null = null;
  const referencePath = ARGS.reference;
  if (referencePath) {
    const facts = (() => {
      try {
        return lstatSync(referencePath);
      } catch (error) {
        return (error as NodeJS.ErrnoException).code ?? 'unreadable';
      }
    })();
    const refusal =
      typeof facts === 'string'
        ? `the reference cannot be read: ${facts}`
        : referenceFileRefusal({
            isSymbolicLink: facts.isSymbolicLink(),
            isFile: facts.isFile(),
            bytes:
              facts.isFile() && !facts.isSymbolicLink()
                ? new Uint8Array(readFileSync(referencePath))
                : new Uint8Array(),
          });
    if (
      !check('preflight: the reference is a readable image file', refusal === null, refusal ?? '')
    )
      finish();
    localReference = {
      path: referencePath,
      sha256: createHash('sha256').update(readFileSync(referencePath)).digest('hex'),
    };
  }
  const off = offMachine({ API, NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL });
  if (!check('preflight: the API and Supabase are this machine', off.length === 0, off.join(', ')))
    finish();
  if (!check('preflight: the local anon key is set', Boolean(SUPABASE_ANON_KEY))) finish();
  const health = await api('/health').catch((error: unknown) => ({
    status: 0,
    json: { error: String(error) } as Rec,
  }));
  if (
    !check(
      'preflight: the API is the loopback proof server, not a real Backend',
      health.status === 200 && health.json.service === 'canvas-image-v2-proof',
      `${health.status} ${String(health.json.service ?? health.json.error ?? '')}`,
    )
  )
    finish();
  const sessionReply = await api('/bench/canvas-image-v2/session');
  const session = sessionReply.json as Rec & ServerSession;
  const run = String(session.run ?? '');
  const brandId = String(session.brand_id ?? '');
  const userId = String(session.owner_user_id ?? '');
  ownerToken = String(session.owner_token ?? '');
  if (
    !check(
      'preflight: the server handed this run its session once',
      sessionReply.status === 200 && Boolean(run && brandId && ownerToken),
      String(sessionReply.status),
    )
  )
    finish();
  evidenceDir = join(RUN_DIR, `canvas-image-v2-${run}`);
  mkdirSync(evidenceDir, { recursive: true });
  check(
    'preflight: server and client write evidence to the same RUN_DIR',
    session.evidence_dir === evidenceDir,
    String(session.evidence_dir),
  );
  check(
    'isolation: a brand and owner minted for this run, not the shared fixture',
    /^[0-9a-f-]{36}$/.test(brandId) && brandId !== SHARED_FIXTURE_BRAND,
    brandId,
  );
  const reference = (session.reference ?? null) as ServerReference | null;
  if (!checkAll([referencePairing(localReference?.sha256 ?? null, reference)])) finish();
  const shots: readonly ProofShot[] = reference ? REFERENCE_SHOTS : PROOF_SHOTS;
  say(
    `api ${API} · run ${run} · mode ${session.mode}${reference ? ` · reference ${reference.sha256.slice(0, 12)}` : ''} · evidence ${evidenceDir}`,
  );

  const db = createClient(String(SUPABASE_URL), String(SUPABASE_ANON_KEY), {
    global: { headers: { Authorization: `Bearer ${ownerToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1–2. Create and save the room as its owner, then read the confirmed revision back.
  const created = await db.schema('brand_profiles').rpc('create_canvas_workspace', {
    p_brand_profile_id: brandId,
    p_name: `Campaña Sendero ${run}`,
  });
  const roomId = String((created.data as Rec | null)?.room_id ?? '');
  if (
    !check(
      'the owner creates the room',
      !created.error && Boolean(roomId),
      created.error?.message ?? roomId,
    )
  )
    finish();
  const graph: { nodes: SavedNode[]; edges: SavedEdge[] } = reference
    ? referenceProofGraph(reference)
    : proofGraph();
  const before = await readRoom(db, brandId, roomId);
  const savedRevision = await saveRoom(
    db,
    brandId,
    roomId,
    userId,
    graph.nodes,
    before.revision,
    graph.edges,
  );
  const saved = await readRoom(db, brandId, roomId);
  check(
    'the saved row is at the revision the save returned',
    saved.revision === savedRevision,
    `${String(saved.revision)} vs ${savedRevision}`,
  );
  if (!checkAll(savedShotChecks(saved.nodes, shots))) finish();
  if (reference && !checkAll(savedReferenceChecks(saved.nodes, saved.edges, reference))) finish();
  check(
    'the visible brief is saved in the room',
    saved.nodes.some(
      (node) =>
        node.id === 'brief' &&
        node.type === 'note' &&
        typeof node.data?.content === 'string' &&
        node.data.content.length > 0 &&
        node.data.content === graph.nodes[0]?.data?.content,
    ),
  );

  // 3. Quote through the real route.
  const quoted = await startRun({
    brandProfileId: brandId,
    roomId,
    nodeIds: SHOT_IDS,
    quote: true,
  });
  keep('1-quote', quoted.raw);
  if (
    !check(
      'the quote is a contract-valid answer',
      quoted.http === 200 && quoted.parsed !== null,
      String(quoted.http),
    )
  )
    finish();
  const quote = quoted.parsed as QuotedResponse;
  if (!checkAll(quoteChecks(quote))) finish();
  const worstCase = quote.quote?.worst_case_minor ?? Number.POSITIVE_INFINITY;

  const scopeReply = await api(
    `/bench/canvas-image-v2/scope?roomId=${encodeURIComponent(roomId)}&nodeIds=${SHOT_IDS.join(',')}`,
  );
  const scope = scopeReply.json as Rec & {
    revision: number;
    digest: string;
    problems: string[];
    pinned?: Rec[];
    scope: { nodes: Array<Rec>; worst_case_minor: number; wires?: Rec[]; inputs?: Rec[] };
  };
  check(
    'the server reads the same confirmed revision it quoted',
    scope.revision === savedRevision,
    `${String(scope.revision)} vs ${savedRevision}`,
  );
  check(
    "the server's scope carries each reviewed prompt and setting verbatim",
    shots.every((shot) =>
      scope.scope?.nodes.some(
        (node) =>
          node.node_id === shot.id &&
          node.prompt === shot.prompt &&
          node.image_size === '512px' &&
          node.aspect_ratio === '1:1' &&
          node.model === 'nano-banana-2',
      ),
    ),
  );
  if (reference)
    check(
      "the server's scope pins the reference version and the hash of its stored bytes",
      scope.scope?.inputs?.length === 1 &&
        scope.scope.inputs[0]?.node_id === REFERENCE_NODE_ID &&
        scope.scope.inputs[0]?.sha256 === localReference?.sha256 &&
        scope.pinned?.length === 1 &&
        scope.pinned[0]?.version_id === reference.version_id &&
        scope.scope?.wires?.length === shots.length,
      `${String(scope.scope?.inputs?.[0]?.sha256).slice(0, 12)}, ${String(scope.scope?.wires?.length)} wire(s)`,
    );
  check(
    'the reviewed scope is the three-image proof',
    (scope.problems ?? []).length === 0,
    (scope.problems ?? []).join('; '),
  );
  check(
    'the scope prices what the route quoted',
    scope.scope?.worst_case_minor === worstCase,
    `${String(scope.scope?.worst_case_minor)} vs ${worstCase}`,
  );

  // 4. The manifest a person reviews.
  keep('quote-manifest', {
    proof: 'canvas-image-v2/1',
    run,
    brand_id: brandId,
    room_id: roomId,
    revision: savedRevision,
    scope_digest: scope.digest,
    worst_case_credits: worstCase,
    worst_case_usd: worstCase / 100,
    hard_cap_credits: HARD_CAP_CREDITS,
    lines: quote.quote?.runs.flatMap((entry) => entry.lines),
    brief: graph.nodes[0]?.data,
    shots,
    reference: reference
      ? {
          local_path: localReference?.path,
          sha256: reference.sha256,
          bytes: reference.bytes,
          width: reference.width,
          height: reference.height,
          asset_id: reference.asset_id,
          version_id: reference.version_id,
          storage_path: reference.storage_path,
        }
      : null,
    wires: scope.scope?.wires ?? [],
    inputs: scope.scope?.inputs ?? [],
    pinned_this_run: scope.pinned ?? [],
    approve_with: {
      [APPROVE_ENV]: scope.digest,
      [MAX_CREDITS_ENV]: worstCase,
      applies_to: reference
        ? `both the proof server and this bench, each with --reference ${localReference?.path}, for a new run (a new brand, room and filed reference; the digest holds the bytes' sha256, not the per-run ids)`
        : 'both the proof server and this bench, for a new run (a new brand and room)',
    },
  });
  note(
    `quote manifest: ${join(evidenceDir, 'quote-manifest.json')} — worst case ${worstCase} credits ($${(worstCase / 100).toFixed(2)}), scope digest ${scope.digest}`,
  );

  // 5. Spend only when both keys are turned and the live scope is the approved one.
  const refusal = confirmRefusal({
    env: process.env,
    session,
    liveDigest: scope.digest,
    worstCaseCredits: worstCase,
    scopeProblems: scope.problems ?? [],
  });
  if (refusal?.startsWith('quote-only')) {
    await quoteOnlyProbes(db, brandId, roomId, userId, savedRevision, quote, graph, scope.digest);
    for (const step of [
      'paid generation of the three shots',
      'queue row: approval, node events, produced_by and cost',
      'Library versions of the produced images',
      'the room files each output on its node',
      'decoded pixels and downloaded files',
    ])
      skip(
        step,
        `quote-only: approve digest ${scope.digest} (${MAX_CREDITS_ENV}<=${HARD_CAP_CREDITS}) to run`,
      );
    unexercised();
    finish();
  }
  if (
    !check(
      'spend approval: both keys match the live scope and price',
      refusal === null,
      refusal ?? '',
    )
  )
    finish();
  await approvedRun(db, brandId, roomId, savedRevision, quote, worstCase, scope.digest, reference);
  unexercised();
  finish();
}

/** Free checks the default run makes: no token, a stale token, other variants as quotes only. */
async function quoteOnlyProbes(
  db: Db,
  brandId: string,
  roomId: string,
  userId: string,
  savedRevision: number,
  quote: QuotedResponse,
  graph: { nodes: SavedNode[]; edges: SavedEdge[] },
  quotedDigest: string,
): Promise<void> {
  const unconfirmed = await startRun({ brandProfileId: brandId, roomId, nodeIds: SHOT_IDS });
  check(
    'a start without the token is quoted back and queues nothing',
    unconfirmed.parsed?.status === 'confirmation_required',
    `${unconfirmed.http} ${String(unconfirmed.parsed?.status ?? JSON.stringify(unconfirmed.raw))}`,
  );

  let fromRevision = savedRevision;
  if (graph.edges.length > 0) {
    // A changed input: shot_2 loses its reference wire. Free, and it must move the digest.
    const unwired = graph.edges.filter((edge) => edge.target !== 'shot_2');
    fromRevision = await saveRoom(db, brandId, roomId, userId, graph.nodes, savedRevision, unwired);
    const moved = await api(
      `/bench/canvas-image-v2/scope?roomId=${encodeURIComponent(roomId)}&nodeIds=${SHOT_IDS.join(',')}`,
    );
    const problems = (moved.json.problems ?? []) as string[];
    check(
      'unwiring the reference from one shot changes the scope digest and names the shot',
      typeof moved.json.digest === 'string' &&
        moved.json.digest !== quotedDigest &&
        problems.some((problem) => problem.startsWith('shot_2 must take exactly one')),
      problems.join('; '),
    );
    const unwiredStart = await startRun({
      brandProfileId: brandId,
      roomId,
      nodeIds: SHOT_IDS,
      confirmToken: quote.confirm_token,
    });
    check(
      'the reviewed token does not start the room after its input changed',
      unwiredStart.parsed?.status === 'confirmation_required',
      `${unwiredStart.http} ${String(unwiredStart.parsed?.status ?? JSON.stringify(unwiredStart.raw))}`,
    );
  }
  const edited = graph.nodes.map((node) =>
    node.id === 'shot_1'
      ? {
          ...node,
          data: { ...node.data, positivePrompt: `${String(node.data.positivePrompt)} Fondo azul.` },
        }
      : node,
  );
  const editedRevision = await saveRoom(
    db,
    brandId,
    roomId,
    userId,
    edited,
    fromRevision,
    graph.edges,
  );
  const stale = await startRun({
    brandProfileId: brandId,
    roomId,
    nodeIds: SHOT_IDS,
    confirmToken: quote.confirm_token,
  });
  check(
    'the reviewed token does not start a room that changed after the quote',
    stale.parsed?.status === 'confirmation_required',
    `revision ${savedRevision} → ${editedRevision}; ${stale.http} ${String(stale.parsed?.status ?? JSON.stringify(stale.raw))}`,
  );
  check('no run row exists for the room', (await runHistory(brandId, roomId)) === 0);

  // Other models and sizes, priced but never run: the coverage the V1 matrix had, as quotes.
  const agentNode = createNodeData('nanoGen', { model: 'nano-banana-2', imageSize: '1024px' }).data;
  check(
    'an agent-written "1024px" is coerced to a legal tier at write time',
    (agentNode as Rec).imageSize === '1K' && coerceImageSize('nano-banana-2', '1024px') === '1K',
    String((agentNode as Rec).imageSize),
  );
  const variants: Array<{ id: string; data: Rec }> = [
    { id: 'variant_nb_16x9', data: { model: 'nano-banana', aspectRatio: '16:9' } },
    {
      id: 'variant_nb2_1k_9x16',
      data: { model: 'nano-banana-2', imageSize: '1K', aspectRatio: '9:16' },
    },
    {
      id: 'variant_nb2_2k_1x1',
      data: { model: 'nano-banana-2', imageSize: '2K', aspectRatio: '1:1' },
    },
    {
      id: 'variant_pro_1k_16x9',
      data: { model: 'nano-banana-pro', imageSize: '1K', aspectRatio: '16:9' },
    },
    {
      id: 'variant_pro_4k_16x9',
      data: { model: 'nano-banana-pro', imageSize: '4K', aspectRatio: '16:9' },
    },
    {
      id: 'variant_nb2_x4',
      data: { model: 'nano-banana-2', imageSize: '512px', aspectRatio: '1:1', variationCount: 4 },
    },
    { id: 'variant_gpt_image_2', data: { model: 'gpt-image-2', aspectRatio: '16:9' } },
  ];
  const withVariants: SavedNode[] = [
    ...edited,
    ...variants.map((variant, index) => ({
      id: variant.id,
      type: 'nanoGen',
      position: { x: 420 * (index + 1), y: 600 },
      ...(createNodeData('nanoGen', {
        ...variant.data,
        positivePrompt: PROOF_SHOTS[0].prompt,
      }) as Pick<SavedNode, 'data' | 'style'>),
    })),
  ];
  await saveRoom(db, brandId, roomId, userId, withVariants, editedRevision, graph.edges);
  const matrix: Rec[] = [];
  for (const variant of variants) {
    const priced = await startRun({
      brandProfileId: brandId,
      roomId,
      nodeIds: [variant.id],
      quote: true,
    });
    const lines =
      priced.parsed?.status === 'quoted' ? priced.parsed.quote.runs.flatMap((r) => r.lines) : [];
    const unknown = priced.parsed?.status === 'quoted' ? priced.parsed.quote.unknown : [];
    matrix.push({
      variant: variant.id,
      settings: variant.data,
      status: priced.parsed?.status,
      lines,
      unknown,
    });
    const pricedAll =
      lines.length > 0 && lines.every((line) => line.amount_minor !== null) && unknown.length === 0;
    if (priced.parsed?.status === 'quoted' && pricedAll)
      rec.record(
        `variant quoted, not run: ${variant.id}`,
        'PASS',
        lines
          .map((line) => `${line.model}×${line.quantity}=${String(line.amount_minor)}`)
          .join(', '),
      );
    else
      skip(
        `variant quoted, not run: ${variant.id}`,
        `unsupported or unpriced on this stack: ${JSON.stringify(unknown.length ? unknown : (priced.parsed ?? priced.raw)).slice(0, 240)}`,
      );
  }
  keep('2-variant-quotes', matrix);
  check('no run row exists after the variant quotes', (await runHistory(brandId, roomId)) === 0);
}

async function approvedRun(
  db: Db,
  brandId: string,
  roomId: string,
  savedRevision: number,
  quote: QuotedResponse,
  worstCase: number,
  digest: string,
  reference: ServerReference | null,
): Promise<void> {
  // One start. A refusal or error is reported, never retried.
  const started = await startRun(
    { brandProfileId: brandId, roomId, nodeIds: SHOT_IDS, confirmToken: quote.confirm_token },
    START_TIMEOUT_MS,
  );
  keep('3-start', started.raw);
  const response = started.parsed;
  if (
    !check(
      'the reviewed token starts one queued server run of exactly the three shots',
      response?.status === 'queued' &&
        [...response.node_ids].sort().join(',') === [...SHOT_IDS].sort().join(','),
      `${started.http} ${String(response?.status ?? JSON.stringify(started.raw))}`,
    ) ||
    response?.status !== 'queued'
  )
    return;
  const runId = response.run_request_id;

  let receipt: Rec = {};
  const deadline = Date.now() + RUN_DEADLINE_MS;
  for (;;) {
    const reply = await api(`/bench/canvas-image-v2/runs/${encodeURIComponent(runId)}`);
    receipt = reply.json;
    const status = String((receipt.row as Rec | undefined)?.status ?? '');
    if (status === 'done' || status === 'error' || Date.now() > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  keep('4-run-receipt', receipt);
  const row = (receipt.row ?? {}) as Rec;
  const approval = ((row.run_spec as Rec | undefined)?.approval ?? {}) as Rec;
  const events = (row.node_events ?? []) as Rec[];
  const produced = (row.produced_by ?? []) as ProducedBy[];
  const total = ((row.cost_so_far as Rec | undefined)?.total ?? {}) as Rec;
  const byNode = ((row.cost_so_far as Rec | undefined)?.by_node ?? {}) as Rec;

  check('the run settled done', row.status === 'done', String(row.error ?? row.status));
  check('the run was attempted once (no retry)', Number(row.attempt) === 1, String(row.attempt));
  check(
    'the queue row carries the approval for the reviewed revision, nodes and price',
    approval.revision === savedRevision &&
      [...((approval.node_ids as string[]) ?? [])].sort().join(',') ===
        [...SHOT_IDS].sort().join(',') &&
      approval.budget_credits === worstCase,
    JSON.stringify(approval),
  );
  check(
    'node events record each shot completed',
    SHOT_IDS.every((id) =>
      events.some((event) => event.node_id === id && event.status === 'completed'),
    ),
    events.map((event) => `${String(event.node_id)}:${String(event.status)}`).join(', '),
  );
  const versions = new Set(produced.map((entry) => entry.output.version_id));
  check(
    'produced_by names one image version per shot, from this run',
    produced.length === 3 &&
      SHOT_IDS.every((id) => produced.some((entry) => entry.node_id === id)) &&
      produced.every((entry) => entry.run_request_id === runId && entry.output.kind === 'image') &&
      versions.size === 3 &&
      !versions.has(null),
    `${produced.length} record(s), ${versions.size} version(s)`,
  );
  const credits = Number(total.credits);
  check(
    'billed within the quote and the approval, three generations',
    Number.isFinite(credits) && credits <= worstCase && Number(total.generations) === 3,
    `${String(total.credits)} credits for ${String(total.generations)} generation(s); quoted ${worstCase}`,
  );
  check(
    'cost is recorded per shot',
    SHOT_IDS.every((id) => id in byNode),
    Object.keys(byNode).join(','),
  );

  const assets = (receipt.assets ?? []) as Rec[];
  const outputs = (receipt.outputs ?? []) as Rec[];
  check(
    "every produced asset is in the proof brand's Library",
    assets.length === 3 && assets.every((asset) => asset.brand_id === brandId),
    `${assets.length} asset(s)`,
  );
  check(
    'every Library version is the one produced_by names, on its asset',
    outputs.length === 3 &&
      produced.every((entry) =>
        outputs.some(
          (out) =>
            out.version_id === entry.output.version_id && out.asset_id === entry.output.asset_id,
        ),
      ),
    `${outputs.length} version(s)`,
  );

  const claims = (receipt.claims ?? []) as Rec[];
  const generations = (receipt.generations ?? []) as Rec[];
  const refused = (receipt.egress_refused ?? []) as Rec[];
  const analysis = refused.filter((entry) => String(entry.path).startsWith('/functions/v1/'));
  check(
    'the server claimed the room once, for the approved digest',
    claims.length === 1 && claims[0]?.verdict === 'claimed' && claims[0]?.digest === digest,
    JSON.stringify(claims.map((claim) => claim.verdict)),
  );
  check(
    'generation ran once per approved shot and nothing else',
    generations.length === 3 &&
      generations.every((entry) => entry.verdict === 'allowed') &&
      new Set(generations.map((entry) => entry.node_id)).size === 3,
    generations.map((entry) => `${String(entry.node_id)}:${String(entry.verdict)}`).join(', '),
  );
  check(
    'one image inference request per shot left the machine (no SDK retry)',
    receipt.inference_calls === 3,
    String(receipt.inference_calls),
  );
  check(
    'no other outbound request was attempted',
    refused.length === analysis.length,
    refused
      .filter((entry) => !analysis.includes(entry))
      .map((entry) => `${String(entry.host)}${String(entry.path)}`)
      .join(', '),
  );
  if (analysis.length)
    note(`media analysis enqueue refused by the proof (${analysis.length}): no paid analysis ran`);

  // Pixels: the server decoded the stored bytes; this client downloads the same object.
  const shots = [];
  for (const entry of produced) {
    const out = outputs.find((candidate) => candidate.version_id === entry.output.version_id);
    const pixels = (out?.pixels ?? {}) as Rec;
    const url = String(out?.signed_url ?? '');
    if (!url || offMachine({ url }).length > 0) {
      check(`${entry.node_id}: a loopback download URL`, false, 'missing or off-machine');
      continue;
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    const bytes = new Uint8Array(await res.arrayBuffer());
    keep(`${entry.node_id}.${fileExtension(bytes)}`, bytes);
    shots.push({
      nodeId: entry.node_id,
      decoded: {
        width: Number(pixels.width),
        height: Number(pixels.height),
        sha256: String(pixels.sha256),
        luminance_std: Number(pixels.luminance_std),
        grid: (pixels.grid ?? []) as number[],
      },
      downloadedSha256: createHash('sha256').update(bytes).digest('hex'),
      header: res.ok ? decodeDimensions(bytes) : null,
    });
  }
  checkAll(pixelChecks(shots, reference?.pixels ?? null));
  if (reference) {
    checkAll(referenceEvidenceChecks(receipt as Parameters<typeof referenceEvidenceChecks>[0]));
    const head = (receipt.reference_asset ?? {}) as Rec;
    check(
      "the reference asset's head is still the filed version, in the proof brand",
      head.head_version_id === reference.version_id && head.brand_id === brandId,
      String(head.head_version_id),
    );
  }

  const room = await readRoom(db, brandId, roomId);
  checkAll(roomReceiptChecks(room.nodes, produced));
  if (reference) {
    checkAll([referenceUnchangedCheck(room.nodes, reference)]);
    checkAll(savedReferenceChecks(room.nodes, room.edges, reference));
  }
  check(
    'the room advanced exactly one revision per filed output',
    room.revision === savedRevision + produced.length,
    `${String(room.revision)} vs ${savedRevision}+${produced.length}`,
  );
  skip(
    reference
      ? 'visual inspection: the reference object and hardware in all three, natural grips, no logo or text'
      : 'visual inspection: same product in all three, on-brand palette, no logo or text',
    `a person opens ${evidenceDir}/shot_*.* — not claimable by this bench`,
  );
}

function unexercised(): void {
  for (const line of [
    'UNEXERCISED: the canvas UI in a browser (node statuses, price chip, the realtime broadcast); the bench calls the same routes and table the canvas uses.',
    'UNEXERCISED: media analysis (analyze_media); the proof server refuses edge-function calls.',
    'UNEXERCISED: paid runs of any variant other than the three 512px nano-banana-2 shots; variants are quoted only.',
    'UNEXERCISED: negative-prompt wiring and variation routing downstream; not part of this proof.',
    "UNEXERCISED: the reference node's product type reaching the model; the server sends the reference image untyped, so only the prompt says it is the product.",
    'UNEXERCISED: a changed reference BYTES live (the free probe unwires a shot); a changed hash is covered offline by policy.test.ts.',
    'LEGACY: the V1 direct generate route and the browser payload builder this bench used are removed on V2.',
    'UNEXERCISED: hosted Supabase, Redis and API; loopback only.',
  ])
    note(line);
}

main().catch((error: unknown) => {
  check('bench', false, error instanceof Error ? error.message : String(error));
  finish();
});
