/**
 * The deterministic half of ai-studio:image:bench (the Canvas V2 image proof), pure so it is
 * tested offline: the Spanish brief and its three shots, the saved-room graph, the quote and
 * room-receipt checks, the gate that decides whether this client may send a confirm token, and
 * the pixel verdicts over what the Backend decoded and this client downloaded.
 */
import { posix } from 'node:path';
import { createNodeData, IMAGE_SIZE_PIXELS } from '@continuum/contracts';

export const PROOF_MODEL = 'nano-banana-2';
export const PROOF_IMAGE_SIZE = '512px';
export const PROOF_ASPECT = '1:1';
/** The three-image proof never bills more than this (1 credit = USD $0.01). */
export const HARD_CAP_CREDITS = 30;
export const APPROVE_ENV = 'CANVAS_IMAGE_V2_APPROVE';
export const MAX_CREDITS_ENV = 'CANVAS_IMAGE_V2_MAX_CREDITS';

const PRODUCT =
  'una botella térmica de acero inoxidable de 750 ml, color verde salvia mate, con tapa de bambú natural y asa de cuerda de algodón crudo';
const NO_MARKS =
  'Sin logotipos, sin texto, sin letras, sin etiquetas y sin marcas de agua en el producto ni en el fondo.';

export const PROOF_BRIEF = [
  'Campaña de lanzamiento «Sendero» de Verde Sendero.',
  `Producto: ${PRODUCT}.`,
  'Público: excursionistas urbanos de 25 a 40 años. Tono sereno y artesanal.',
  'Entregables: tres fotos de producto 1:1 a 512 px, el mismo producto en las tres, con la paleta salvia, terracota y arena de la marca.',
  NO_MARKS,
].join('\n');

export const PROOF_SHOTS = [
  {
    id: 'shot_1',
    label: 'Toma 1: frontal sobre piedra',
    prompt: `Foto de producto: ${PRODUCT}, de pie sobre una losa de piedra gris clara, vista frontal a la altura del producto, luz natural lateral suave, fondo de lino color arena desenfocado. ${NO_MARKS}`,
  },
  {
    id: 'shot_2',
    label: 'Toma 2: cenital sobre madera',
    prompt: `Foto cenital: ${PRODUCT}, acostada sobre una tabla de madera clara junto a una manta de lino terracota doblada, una brújula de latón y ramas de eucalipto, sombras suaves. ${NO_MARKS}`,
  },
  {
    id: 'shot_3',
    label: 'Toma 3: en la mano, en el sendero',
    prompt: `Foto de estilo de vida: una mano sostiene ${PRODUCT} al borde de un sendero de montaña al amanecer, pinos desenfocados al fondo, tonos salvia y terracota. ${NO_MARKS}`,
  },
] as const;

export const SHOT_IDS: string[] = PROOF_SHOTS.map((shot) => shot.id);
export const BRIEF_NODE_ID = 'brief';

export interface ProofShot {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
}

// ─── Reference mode: one canonical, owned product image wired into every shot ────────────────

export const REFERENCE_NODE_ID = 'reference';
export const REFERENCE_SOURCE_HANDLE = 'image';
export const REFERENCE_TARGET_HANDLE = 'ref-image';
export const REFERENCE_TYPE = 'product';
export const REFERENCE_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Every reference shot says this instead of describing the product again. The hardware is told
 * as what it IS (positive visual invariants), never as a list of parts it must not have: naming
 * a forbidden part primes the model to draw it (the second live run added two rings beside the
 * cap after a prompt that named rings). The reference supplies the object only, never the scene:
 * the first live hero copied the reference's framing, slab and linen.
 */
export const HARDWARE_INVARIANTS =
  'Su herraje es exactamente este: un único cordón de algodón crudo que nace directamente de cada lado de la tapa de bambú y forma un arco limpio por encima de ella; el cuello es liso, con un solo collarín plateado al ras entre la tapa y el cuerpo.';
const SAME_OBJECT = `El producto es exactamente la botella de la imagen de referencia, idéntica en forma, color, acabado y proporciones. ${HARDWARE_INVARIANTS} Usa la imagen de referencia solo para el objeto; la escena, la superficie, el fondo, el encuadre y la luz son los de esta descripción.`;
const NATURAL_GRIP =
  'Si aparece una mano, rodea con naturalidad el cuerpo de la botella o sostiene el cordón por lo alto de su arco, sobre la tapa.';

/** Hardware words a reference prompt never says: naming them primes the model to draw them. */
export const PRIMING_HARDWARE = /\baros?\b|anilla|argolla|mosquet|correa|gancho|hebilla|\bD\b/i;

export const REFERENCE_BRIEF = [
  'Campaña de lanzamiento «Sendero» de Verde Sendero.',
  'Producto canónico: la imagen «Referencia: producto canónico» de este lienzo, el mismo objeto en las tres fotos.',
  'Público: excursionistas urbanos de 25 a 40 años. Tono sereno y artesanal.',
  'Entregables: una foto hero, una cenital y una al aire libre, 1:1 a 512 px, con la paleta salvia, terracota y arena de la marca.',
  NO_MARKS,
].join('\n');

export const REFERENCE_SHOTS: readonly ProofShot[] = [
  {
    id: 'shot_1',
    label: 'Hero: el producto de la referencia',
    prompt: `Foto hero de campaña, con dirección de arte propia. ${SAME_OBJECT} Cámara baja, casi a ras del plinto, mirando ligeramente hacia arriba. La botella está de pie en el tercio derecho del encuadre, sobre un plinto escalonado de terracota mate, contra un fondo liso verde salvia. Sol directo desde la izquierda que proyecta una sombra diagonal nítida sobre los escalones y el fondo. El tercio izquierdo queda vacío, solo fondo salvia y luz. ${NO_MARKS}`,
  },
  {
    id: 'shot_2',
    label: 'Cenital: el producto de la referencia',
    prompt: `Foto cenital, cámara a 90 grados sobre la mesa. ${SAME_OBJECT} El producto acostado sobre una tabla de madera clara junto a una manta de lino terracota doblada y ramas de eucalipto; el cordón descansa en su arco junto a la tapa. ${NO_MARKS}`,
  },
  {
    id: 'shot_3',
    label: 'Exterior: el producto de la referencia',
    prompt: `Foto al aire libre. ${SAME_OBJECT} El producto de pie sobre una roca plana al borde de un sendero de montaña al amanecer, pinos desenfocados al fondo, luz cálida y tonos salvia y terracota. ${NATURAL_GRIP} ${NO_MARKS}`,
  },
];

/** The reference the server filed in the proof brand's Library, as its session hands it out. */
export interface ServerReference {
  node_id: string;
  asset_id: string;
  version_id: string;
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  pixels: DecodedPixels | null;
}

export interface SavedEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  type?: string;
}

export type BenchArgs =
  | { mode: 'ok'; reference: string | null; json: boolean }
  | { mode: 'refused'; reason: string };

/**
 * The bench's arguments: at most one `--reference <absolute normal path>` (or
 * `--reference=<path>`), ruled exactly as the server rules its own, and at most one `--json`,
 * which prints only the Recorder envelope. Anything else, or either flag twice, refuses.
 */
export function parseBenchArgs(argv: readonly string[]): BenchArgs {
  let path: string | null = null;
  let json = false;
  const refused = (reason: string): BenchArgs => ({ mode: 'refused', reason });
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      if (json) return refused('--json is given more than once.');
      json = true;
      continue;
    }
    let value: string | undefined;
    if (arg === '--reference') {
      value = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--reference=')) value = arg.slice('--reference='.length);
    else return refused(`unknown argument ${arg}; only --reference <absolute path> and --json.`);
    if (path !== null) return refused('--reference is given more than once.');
    if (!value || value.startsWith('--'))
      return refused('--reference needs an absolute file path.');
    if (!value.startsWith('/')) return refused(`--reference must be absolute, got ${value}.`);
    if (posix.normalize(value) !== value || value.endsWith('/'))
      return refused(`--reference must be a normal file path, got ${value}.`);
    path = value;
  }
  return { mode: 'ok', reference: path, json };
}

/** Why these bytes cannot be the canonical reference (read through lstat), or null. */
export function referenceFileRefusal(file: {
  isSymbolicLink: boolean;
  isFile: boolean;
  bytes: Uint8Array;
}): string | null {
  if (file.isSymbolicLink) return 'the reference is a symbolic link; give the file itself.';
  if (!file.isFile) return 'the reference is not a regular file.';
  const size = file.bytes.byteLength;
  if (size < 1 || size > REFERENCE_MAX_BYTES)
    return `the reference is ${size} bytes; it must be 1..${REFERENCE_MAX_BYTES}.`;
  if (!['jpg', 'png', 'webp'].includes(fileExtension(file.bytes)))
    return 'the reference must be a JPEG, PNG or WebP file.';
  const header = decodeDimensions(file.bytes);
  if (!header || [header.width, header.height].some((edge) => edge < 64 || edge > 4096))
    return `the reference is ${header ? `${header.width}x${header.height}` : 'undecodable'}; each edge must be 64..4096 px.`;
  return null;
}

/** The server was given the same file as this bench, or both were given none. */
export function referencePairing(
  localSha256: string | null,
  server: Pick<ServerReference, 'sha256'> | null | undefined,
): Verdict {
  const serverSha = server?.sha256 ?? null;
  return verdict(
    localSha256 === null
      ? 'reference: neither the server nor this bench was given one'
      : 'reference: the server filed the exact bytes this bench was given',
    localSha256 === serverSha,
    `${localSha256?.slice(0, 12) ?? 'none'} vs ${serverSha?.slice(0, 12) ?? 'none'}`,
  );
}

const ratioOf = (width: number, height: number): string => {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height) || 1;
  return `${width / d}:${height / d}`;
};

/**
 * The reference room: the brief note, the canonical image as a visible, product-typed image node
 * holding the filed Library version, and the three shots, each taking it on its `ref-image`.
 */
export function referenceProofGraph(reference: ServerReference): {
  nodes: SavedNode[];
  edges: SavedEdge[];
} {
  const brief: SavedNode = {
    id: BRIEF_NODE_ID,
    type: 'note',
    position: { x: 0, y: 0 },
    ...(createNodeData('note', { content: REFERENCE_BRIEF.replaceAll('\n', '<br>') }) as Pick<
      SavedNode,
      'data' | 'style'
    >),
  };
  const created = createNodeData('image', {}) as Pick<SavedNode, 'data' | 'style'>;
  const source: SavedNode = {
    id: REFERENCE_NODE_ID,
    type: 'image',
    position: { x: 0, y: 420 },
    ...created,
    data: {
      ...created.data,
      label: 'Referencia: producto canónico',
      assetId: reference.asset_id,
      assetVersionId: reference.version_id,
      bucket: reference.bucket,
      sourcePath: reference.storage_path,
      fileName: reference.file_name,
      referenceType: REFERENCE_TYPE,
      aspectRatio: ratioOf(reference.width, reference.height),
    },
  };
  const shots = REFERENCE_SHOTS.map(
    (shot, index): SavedNode => ({
      id: shot.id,
      type: 'nanoGen',
      position: { x: 420 * (index + 1), y: 0 },
      ...(createNodeData('nanoGen', {
        label: shot.label,
        model: PROOF_MODEL,
        imageSize: PROOF_IMAGE_SIZE,
        aspectRatio: PROOF_ASPECT,
        positivePrompt: shot.prompt,
        variationCount: 1,
      }) as Pick<SavedNode, 'data' | 'style'>),
    }),
  );
  const edges = REFERENCE_SHOTS.map(
    (shot): SavedEdge => ({
      id: `${REFERENCE_NODE_ID}-${shot.id}`,
      source: REFERENCE_NODE_ID,
      sourceHandle: REFERENCE_SOURCE_HANDLE,
      target: shot.id,
      targetHandle: REFERENCE_TARGET_HANDLE,
    }),
  );
  return { nodes: [brief, source, ...shots], edges };
}

/** The saved room shows the filed reference and wires it, and only it, into every shot. */
export function savedReferenceChecks(
  nodes: ReadonlyArray<{ id: string; type?: string; data?: unknown }>,
  edges: ReadonlyArray<{
    source?: string;
    target?: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }>,
  reference: Pick<ServerReference, 'asset_id' | 'version_id' | 'bucket' | 'storage_path'>,
): Verdict[] {
  const node = nodes.find((candidate) => candidate.id === REFERENCE_NODE_ID);
  const data = (node?.data ?? {}) as Record<string, unknown>;
  return [
    verdict(
      'saved room shows the reference as a product-typed image holding the filed version',
      node?.type === 'image' &&
        data.assetId === reference.asset_id &&
        data.assetVersionId === reference.version_id &&
        data.bucket === reference.bucket &&
        data.sourcePath === reference.storage_path &&
        data.referenceType === REFERENCE_TYPE &&
        typeof data.label === 'string' &&
        data.label.length > 0,
      `${String(node?.type)} ${String(data.assetVersionId)} ${String(data.referenceType)}`,
    ),
    ...REFERENCE_SHOTS.map((shot) => {
      const into = edges.filter((edge) => edge.target === shot.id);
      return verdict(
        `saved room wires the reference into ${shot.id}, and nothing else`,
        into.length === 1 &&
          into[0].source === REFERENCE_NODE_ID &&
          into[0].sourceHandle === REFERENCE_SOURCE_HANDLE &&
          into[0].targetHandle === REFERENCE_TARGET_HANDLE,
        into.map((edge) => `${String(edge.source)}:${String(edge.targetHandle)}`).join(', ') ||
          'none',
      );
    }),
  ];
}

/** After the run the reference node still holds the same filed version (outputs never land on it). */
export function referenceUnchangedCheck(
  nodes: ReadonlyArray<{ id: string; data?: unknown }>,
  reference: Pick<ServerReference, 'asset_id' | 'version_id'>,
): Verdict {
  const data = (nodes.find((node) => node.id === REFERENCE_NODE_ID)?.data ?? {}) as Record<
    string,
    unknown
  >;
  return verdict(
    'the reference node still holds the filed version after the run',
    data.assetId === reference.asset_id && data.assetVersionId === reference.version_id,
    String(data.assetVersionId),
  );
}

/**
 * The provider really received the reference: every generation carried exactly the filed object,
 * every inference request carried its bytes, and the storage object was read once per shot.
 */
export function referenceEvidenceChecks(receipt: {
  generations?: ReadonlyArray<Record<string, unknown>>;
  inference_records?: ReadonlyArray<Record<string, unknown>>;
  reference_reads?: number;
}): Verdict[] {
  const generations = receipt.generations ?? [];
  const records = receipt.inference_records ?? [];
  return [
    verdict(
      'each generation carried exactly the filed reference',
      generations.length === SHOT_IDS.length &&
        generations.every(
          (entry) => entry.carries_filed_reference === true && entry.reference_count === 1,
        ),
      generations
        .map((entry) => `${String(entry.node_id)}:${String(entry.reference_count)}`)
        .join(', '),
    ),
    verdict(
      "each image inference request carried the reference's exact bytes",
      records.length === SHOT_IDS.length &&
        records.every((entry) => entry.carries_reference === true),
      records.map((entry) => String(entry.carries_reference)).join(', '),
    ),
    verdict(
      'the stored reference was read for every shot',
      Number(receipt.reference_reads) >= SHOT_IDS.length,
      String(receipt.reference_reads),
    ),
  ];
}

export interface SavedNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  style?: Record<string, unknown>;
}

/** The room a person would build: the brief as an unwired note, and one image node per shot. */
export function proofGraph(): { nodes: SavedNode[]; edges: [] } {
  const brief: SavedNode = {
    id: BRIEF_NODE_ID,
    type: 'note',
    position: { x: 0, y: 0 },
    ...(createNodeData('note', { content: PROOF_BRIEF.replaceAll('\n', '<br>') }) as Pick<
      SavedNode,
      'data' | 'style'
    >),
  };
  const shots = PROOF_SHOTS.map(
    (shot, index): SavedNode => ({
      id: shot.id,
      type: 'nanoGen',
      position: { x: 420 * (index + 1), y: 0 },
      ...(createNodeData('nanoGen', {
        label: shot.label,
        model: PROOF_MODEL,
        imageSize: PROOF_IMAGE_SIZE,
        aspectRatio: PROOF_ASPECT,
        positivePrompt: shot.prompt,
        variationCount: 1,
      }) as Pick<SavedNode, 'data' | 'style'>),
    }),
  );
  return { nodes: [brief, ...shots], edges: [] };
}

export interface Verdict {
  name: string;
  ok: boolean;
  detail: string;
}
const verdict = (name: string, ok: boolean, detail = ''): Verdict => ({ name, ok, detail });

/** The saved shot nodes carry exactly the reviewed settings and prompts. */
export function savedShotChecks(
  nodes: ReadonlyArray<{ id: string; type?: string; data?: unknown }>,
  shots: readonly ProofShot[] = PROOF_SHOTS,
): Verdict[] {
  return shots.map((shot) => {
    const node = nodes.find((candidate) => candidate.id === shot.id);
    const data = (node?.data ?? {}) as Record<string, unknown>;
    const ok =
      node?.type === 'nanoGen' &&
      data.model === PROOF_MODEL &&
      data.imageSize === PROOF_IMAGE_SIZE &&
      data.aspectRatio === PROOF_ASPECT &&
      data.positivePrompt === shot.prompt &&
      Number(data.variationCount ?? 1) === 1;
    return verdict(
      `saved room holds ${shot.id} as reviewed`,
      ok,
      `${String(node?.type)} ${String(data.model)} ${String(data.imageSize)} ${String(data.aspectRatio)}`,
    );
  });
}

interface QuoteLine {
  node_id: string;
  kind: string;
  model: string;
  quantity: number;
  amount_minor: number | null;
}
export interface QuotedResponse {
  status: string;
  node_ids?: string[];
  blocked?: Array<{ node_id: string; reason: string }>;
  confirm_token?: string;
  quote?: {
    runs: Array<{ lines: QuoteLine[]; attempts_max: number }>;
    expected_minor: number;
    worst_case_minor: number;
    unknown: Array<{ node_id: string; reason: string }>;
  };
}

/** The quote prices exactly the three shots, one priced image each, one attempt, under the cap. */
export function quoteChecks(response: QuotedResponse, capCredits = HARD_CAP_CREDITS): Verdict[] {
  const quote = response.quote;
  const lines = quote?.runs.flatMap((run) => run.lines) ?? [];
  const sorted = (ids: readonly string[] | undefined) => [...(ids ?? [])].sort().join(',');
  return [
    verdict(
      'quote answers `quoted` and queues nothing',
      response.status === 'quoted',
      response.status,
    ),
    verdict(
      'quote runs exactly the three shots (the brief note is not runnable)',
      sorted(response.node_ids) === sorted(SHOT_IDS),
      sorted(response.node_ids),
    ),
    verdict(
      'quote blocks nothing',
      (response.blocked ?? []).length === 0,
      JSON.stringify(response.blocked ?? []),
    ),
    verdict(
      'quote mints the single-use confirm token for this revision, node set and price',
      typeof response.confirm_token === 'string' && response.confirm_token.length > 0,
    ),
    verdict(
      'quote prices one image per shot, every line priced',
      lines.length === SHOT_IDS.length &&
        SHOT_IDS.every((id) => lines.some((line) => line.node_id === id)) &&
        lines.every(
          (line) => line.kind === 'image' && line.quantity === 1 && line.amount_minor !== null,
        ),
      lines.map((line) => `${line.node_id}:${line.model}=${String(line.amount_minor)}`).join(', '),
    ),
    verdict(
      'quote holds no unknown cost',
      (quote?.unknown ?? []).length === 0,
      (quote?.unknown ?? []).map((entry) => `${entry.node_id}: ${entry.reason}`).join('; '),
    ),
    verdict(
      'quote allows one attempt per node (no retry billed)',
      (quote?.runs ?? []).length > 0 && (quote?.runs ?? []).every((run) => run.attempts_max === 1),
      (quote?.runs ?? []).map((run) => run.attempts_max).join(','),
    ),
    verdict(
      `quote worst case fits the ${capCredits}-credit cap`,
      quote !== undefined && quote.worst_case_minor <= capCredits,
      `${String(quote?.worst_case_minor)} credits ($${((quote?.worst_case_minor ?? 0) / 100).toFixed(2)})`,
    ),
  ];
}

export interface ServerSession {
  mode: 'quote-only' | 'armed';
  max_credits: number;
  approved_digest: string | null;
}

/**
 * Whether this client may send the confirm token: both keys turned (the server armed and this
 * process approved), the same digest on both, the live scope equal to it, and the price inside
 * both caps. Null admits.
 */
export function confirmRefusal(args: {
  env: Record<string, string | undefined>;
  session: ServerSession;
  liveDigest: string;
  worstCaseCredits: number;
  scopeProblems: readonly string[];
}): string | null {
  const digest = args.env[APPROVE_ENV]?.trim();
  const cap = args.env[MAX_CREDITS_ENV]?.trim();
  if (!digest && !cap) return 'quote-only: no approval was given to this run.';
  if (!digest || !cap)
    return `${APPROVE_ENV} and ${MAX_CREDITS_ENV} approve together; only one is set.`;
  const maxCredits = Number(cap);
  if (!/^\d+$/.test(cap) || maxCredits < 1 || maxCredits > HARD_CAP_CREDITS)
    return `${MAX_CREDITS_ENV} must be 1..${HARD_CAP_CREDITS}, got ${cap}.`;
  if (args.session.mode !== 'armed') return 'the server is quote-only; it would refuse the run.';
  if (args.session.approved_digest !== digest || args.session.max_credits !== maxCredits)
    return 'the server was armed with a different approval than this client.';
  if (args.liveDigest !== digest)
    return `the room's live scope ${args.liveDigest} is not the approved ${digest}.`;
  if (args.scopeProblems.length) return args.scopeProblems.join('; ');
  if (args.worstCaseCredits > maxCredits)
    return `worst case ${args.worstCaseCredits} credits is over the approved ${maxCredits}.`;
  return null;
}

// ─── After the run ───────────────────────────────────────────────────────────────────────────

export interface ProducedBy {
  run_request_id: string;
  node_id: string;
  output: { kind: string; asset_id: string | null; version_id: string | null };
}

/** Each shot's node in the saved room shows the exact Library version the run produced. */
export function roomReceiptChecks(
  nodes: ReadonlyArray<{ id: string; data?: unknown }>,
  produced: readonly ProducedBy[],
): Verdict[] {
  return SHOT_IDS.map((id) => {
    const data = (nodes.find((node) => node.id === id)?.data ?? {}) as Record<string, unknown>;
    const record = produced.find((entry) => entry.node_id === id);
    return verdict(
      `the room shows ${id}'s produced Library version`,
      Boolean(record?.output.asset_id) &&
        data.assetId === record?.output.asset_id &&
        data.assetVersionId === record?.output.version_id &&
        typeof data.generatedImageStoragePath === 'string',
      `node ${String(data.assetVersionId)} vs run ${String(record?.output.version_id)}`,
    );
  });
}

export interface DecodedPixels {
  width: number;
  height: number;
  sha256: string;
  luminance_std: number;
  grid: number[];
}

export const MIN_LUMINANCE_STD = 8;
export const MIN_GRID_DIFFERENCE = 6;

/** Mean absolute difference of two grey grids, 0..255. */
export function gridDifference(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

/**
 * Per shot: the size asked for (a 512 px budget, measured as the geometric mean of the decoded
 * edges, within 10%), the shape asked for (1:1 within 5%), not blank, and the bytes downloaded
 * are the bytes decoded. Across shots: three different files and three visibly different images.
 */
export function pixelChecks(
  shots: ReadonlyArray<{
    nodeId: string;
    decoded: DecodedPixels;
    downloadedSha256: string;
    header: { width: number; height: number } | null;
  }>,
  reference?: Pick<DecodedPixels, 'sha256' | 'grid'> | null,
): Verdict[] {
  const tier = IMAGE_SIZE_PIXELS[PROOF_IMAGE_SIZE];
  const checks = shots.flatMap(({ nodeId, decoded, downloadedSha256, header }) => {
    const edge = Math.sqrt(decoded.width * decoded.height);
    const ratio = decoded.height > 0 ? decoded.width / decoded.height : 0;
    return [
      verdict(
        `${nodeId}: decoded pixels are ~${tier}px`,
        Math.abs(edge - tier) / tier <= 0.1,
        `${decoded.width}x${decoded.height}`,
      ),
      verdict(`${nodeId}: decoded pixels are 1:1`, Math.abs(ratio - 1) <= 0.05, ratio.toFixed(3)),
      verdict(
        `${nodeId}: the image is not blank or flat`,
        decoded.luminance_std >= MIN_LUMINANCE_STD,
        `luminance std ${decoded.luminance_std}`,
      ),
      verdict(
        `${nodeId}: the downloaded file is the decoded file`,
        downloadedSha256 === decoded.sha256 &&
          header !== null &&
          header.width === decoded.width &&
          header.height === decoded.height,
        `${downloadedSha256.slice(0, 12)} vs ${decoded.sha256.slice(0, 12)}`,
      ),
    ];
  });
  const hashes = new Set(shots.map((shot) => shot.decoded.sha256));
  checks.push(
    verdict(
      'three distinct files',
      hashes.size === shots.length && shots.length === 3,
      `${hashes.size}`,
    ),
  );
  const pairs: string[] = [];
  let distinct = shots.length === 3;
  for (let i = 0; i < shots.length; i++)
    for (let j = i + 1; j < shots.length; j++) {
      const difference = gridDifference(shots[i].decoded.grid, shots[j].decoded.grid);
      pairs.push(`${shots[i].nodeId}/${shots[j].nodeId}=${difference.toFixed(1)}`);
      if (difference < MIN_GRID_DIFFERENCE) distinct = false;
    }
  checks.push(verdict('three visibly different shots', distinct, pairs.join(', ')));
  if (reference)
    for (const shot of shots) {
      const difference = gridDifference(shot.decoded.grid, reference.grid);
      checks.push(
        verdict(
          `${shot.nodeId}: a new image, not a copy of the reference`,
          shot.decoded.sha256 !== reference.sha256 && difference >= MIN_GRID_DIFFERENCE,
          `grid difference ${difference.toFixed(1)}`,
        ),
      );
    }
  return checks;
}

/** Width and height from the file header (PNG, JPEG or WebP), without decoding pixels. */
export function decodeDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
        return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
      offset += 2 + view.getUint16(offset + 2);
    }
    return null;
  }
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  if (bytes.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8X')
      return {
        width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
        height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      };
    if (chunk === 'VP8 ')
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    if (chunk === 'VP8L') {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export const fileExtension = (bytes: Uint8Array): string => {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (bytes[0] === 0x52 && bytes[8] === 0x57) return 'webp';
  return 'bin';
};

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** The names among these URLs that are not this machine (never the values). */
export function offMachine(urls: Record<string, string | undefined>): string[] {
  return Object.entries(urls).flatMap(([name, url]) => {
    try {
      return url && LOOPBACK.has(new URL(url).hostname) ? [] : [name];
    } catch {
      return [name];
    }
  });
}
