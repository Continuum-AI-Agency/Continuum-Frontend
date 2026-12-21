import { describe, expect, it } from 'bun:test';
import {
  APPROVE_ENV,
  confirmRefusal,
  decodeDimensions,
  gridDifference,
  HARDWARE_INVARIANTS,
  MAX_CREDITS_ENV,
  offMachine,
  PRIMING_HARDWARE,
  PROOF_BRIEF,
  PROOF_SHOTS,
  parseBenchArgs,
  pixelChecks,
  proofGraph,
  type QuotedResponse,
  quoteChecks,
  REFERENCE_BRIEF,
  REFERENCE_SHOTS,
  referenceEvidenceChecks,
  referenceFileRefusal,
  referencePairing,
  referenceProofGraph,
  referenceUnchangedCheck,
  roomReceiptChecks,
  type ServerReference,
  SHOT_IDS,
  savedReferenceChecks,
  savedShotChecks,
} from './proof';

const failing = (verdicts: Array<{ name: string; ok: boolean }>) =>
  verdicts.filter((entry) => !entry.ok).map((entry) => entry.name);

describe('proofGraph', () => {
  const { nodes, edges } = proofGraph();
  it('saves the brief as an unwired note and three distinct 512px 1:1 nano-banana-2 shots', () => {
    expect(edges).toEqual([]);
    expect(nodes[0]?.data?.content).toBe(PROOF_BRIEF.replaceAll('\n', '<br>'));
    expect(nodes.map((node) => node.type)).toEqual(['note', 'nanoGen', 'nanoGen', 'nanoGen']);
    expect(failing(savedShotChecks(nodes))).toEqual([]);
    expect(new Set(PROOF_SHOTS.map((shot) => shot.prompt)).size).toBe(3);
  });
  it('keeps the product identical and asks for no logo or text in every shot', () => {
    for (const shot of PROOF_SHOTS) {
      expect(shot.prompt).toContain('verde salvia mate');
      expect(shot.prompt).toContain('Sin logotipos, sin texto');
    }
  });
  it('flags a saved shot that drifted from the reviewed settings', () => {
    const drifted = nodes.map((node) =>
      node.id === 'shot_2' ? { ...node, data: { ...node.data, imageSize: '1K' } } : node,
    );
    expect(failing(savedShotChecks(drifted))).toEqual(['saved room holds shot_2 as reviewed']);
  });
});

const quoted = (amount: number | null = 4, attempts = 1): QuotedResponse => ({
  status: 'quoted',
  node_ids: [...SHOT_IDS],
  blocked: [],
  confirm_token: 'token',
  quote: {
    runs: [
      {
        attempts_max: attempts,
        lines: SHOT_IDS.map((node_id) => ({
          node_id,
          kind: 'image',
          model: 'm',
          quantity: 1,
          amount_minor: amount,
        })),
      },
    ],
    expected_minor: (amount ?? 0) * 3,
    worst_case_minor: (amount ?? 0) * 3 * attempts,
    unknown: amount === null ? [{ node_id: 'shot_1', reason: 'no price row' }] : [],
  },
});

describe('quoteChecks', () => {
  it('passes a priced three-shot quote under the cap', () => {
    expect(failing(quoteChecks(quoted()))).toEqual([]);
  });
  it('fails over the cap, unpriced, with retries, or without a token', () => {
    expect(failing(quoteChecks(quoted(11)))).toEqual(['quote worst case fits the 30-credit cap']);
    expect(failing(quoteChecks(quoted(null)))).toContain('quote holds no unknown cost');
    expect(failing(quoteChecks(quoted(4, 2)))).toContain(
      'quote allows one attempt per node (no retry billed)',
    );
    expect(failing(quoteChecks({ ...quoted(), confirm_token: undefined }))).toHaveLength(1);
    expect(failing(quoteChecks({ ...quoted(), node_ids: [...SHOT_IDS, 'brief'] }))).toHaveLength(1);
  });
});

describe('confirmRefusal', () => {
  const digest = 'b'.repeat(64);
  const session = { mode: 'armed' as const, max_credits: 12, approved_digest: digest };
  const base = {
    env: { [APPROVE_ENV]: digest, [MAX_CREDITS_ENV]: '12' },
    session,
    liveDigest: digest,
    worstCaseCredits: 12,
    scopeProblems: [],
  };
  it('admits only when both keys match the live scope and price', () => {
    expect(confirmRefusal(base)).toBeNull();
  });
  it('refuses by default, half-set, over the hard cap, or against a quote-only server', () => {
    expect(confirmRefusal({ ...base, env: {} })).toContain('quote-only');
    expect(confirmRefusal({ ...base, env: { [APPROVE_ENV]: digest } })).toContain('together');
    expect(confirmRefusal({ ...base, env: { ...base.env, [MAX_CREDITS_ENV]: '31' } })).toContain(
      '1..30',
    );
    expect(
      confirmRefusal({
        ...base,
        session: { mode: 'quote-only', max_credits: 0, approved_digest: null },
      }),
    ).toContain('server is quote-only');
  });
  it('refuses a changed room, a different server approval, or a dearer run', () => {
    expect(confirmRefusal({ ...base, liveDigest: 'c'.repeat(64) })).toContain('not the approved');
    expect(confirmRefusal({ ...base, session: { ...session, max_credits: 30 } })).toContain(
      'different approval',
    );
    expect(confirmRefusal({ ...base, worstCaseCredits: 13 })).toContain('over the approved 12');
    expect(confirmRefusal({ ...base, scopeProblems: ['two shots share a prompt'] })).toContain(
      'share',
    );
  });
});

describe('roomReceiptChecks', () => {
  const produced = SHOT_IDS.map((node_id, i) => ({
    run_request_id: 'run',
    node_id,
    output: { kind: 'image', asset_id: `asset-${i}`, version_id: `version-${i}` },
  }));
  const filed = SHOT_IDS.map((id, i) => ({
    id,
    data: {
      assetId: `asset-${i}`,
      assetVersionId: `version-${i}`,
      generatedImageStoragePath: `p/${i}.png`,
    },
  }));
  it('passes when every shot node shows its produced version', () => {
    expect(failing(roomReceiptChecks(filed, produced))).toEqual([]);
  });
  it('fails a node that shows another version or none', () => {
    const swapped = [{ ...filed[1], id: 'shot_1' }, { ...filed[0], id: 'shot_2' }, filed[2]];
    expect(failing(roomReceiptChecks(swapped, produced))).toHaveLength(2);
    expect(failing(roomReceiptChecks([], produced))).toHaveLength(3);
  });
});

const grid = (value: (i: number) => number) => Array.from({ length: 256 }, (_, i) => value(i));
const shot = (nodeId: string, sha: string, cells: number[], width = 512, height = 512) => ({
  nodeId,
  decoded: { width, height, sha256: sha, luminance_std: 40, grid: cells },
  downloadedSha256: sha,
  header: { width, height },
});

describe('pixelChecks', () => {
  const shots = [
    shot(
      'shot_1',
      'a',
      grid((i) => i % 256),
    ),
    shot(
      'shot_2',
      'b',
      grid((i) => 255 - (i % 256)),
    ),
    shot(
      'shot_3',
      'c',
      grid((i) => (i * 7) % 256),
    ),
  ];
  it('passes three distinct 512px squares downloaded intact', () => {
    expect(failing(pixelChecks(shots))).toEqual([]);
  });
  it('fails the wrong size or shape, a flat image, a corrupted download and duplicate shots', () => {
    expect(
      failing(
        pixelChecks([shot('shot_1', 'a', shots[0].decoded.grid, 1024, 1024), shots[1], shots[2]]),
      ),
    ).toEqual(['shot_1: decoded pixels are ~512px']);
    expect(
      failing(
        pixelChecks([shot('shot_1', 'a', shots[0].decoded.grid, 512, 640), shots[1], shots[2]]),
      ),
    ).toContain('shot_1: decoded pixels are 1:1');
    const flat = { ...shots[0], decoded: { ...shots[0].decoded, luminance_std: 1 } };
    expect(failing(pixelChecks([flat, shots[1], shots[2]]))).toEqual([
      'shot_1: the image is not blank or flat',
    ]);
    const corrupted = { ...shots[0], downloadedSha256: 'z' };
    expect(failing(pixelChecks([corrupted, shots[1], shots[2]]))).toEqual([
      'shot_1: the downloaded file is the decoded file',
    ]);
    const twin = shot('shot_3', 'a', shots[0].decoded.grid);
    expect(failing(pixelChecks([shots[0], shots[1], twin]))).toEqual([
      'three distinct files',
      'three visibly different shots',
    ]);
    expect(failing(pixelChecks(shots.slice(0, 2)))).toContain('three distinct files');
  });
  it('measures grid difference as mean absolute difference', () => {
    expect(gridDifference([0, 10], [10, 0])).toBe(10);
    expect(gridDifference([1], [1, 2])).toBe(0);
  });
});

describe('decodeDimensions', () => {
  it('reads PNG, JPEG and WebP headers', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    new DataView(png.buffer).setUint32(16, 512);
    new DataView(png.buffer).setUint32(20, 384);
    expect(decodeDimensions(png)).toEqual({ width: 512, height: 384 });

    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x80, 0x02, 0x00, 0, 0, 0,
    ]);
    expect(decodeDimensions(jpeg)).toEqual({ width: 512, height: 384 });

    const webp = new Uint8Array(30);
    webp.set(
      [...'RIFF'].map((c) => c.charCodeAt(0)),
      0,
    );
    webp.set(
      [...'WEBPVP8X'].map((c) => c.charCodeAt(0)),
      8,
    );
    webp.set([0xff, 0x01, 0x00, 0x7f, 0x01, 0x00], 24);
    expect(decodeDimensions(webp)).toEqual({ width: 512, height: 384 });

    expect(decodeDimensions(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe('offMachine', () => {
  it('names only the off-machine or missing URLs', () => {
    expect(
      offMachine({
        API: 'http://127.0.0.1:4000',
        DB: 'https://x.supabase.co',
        NONE: undefined,
        BAD: 'nope',
      }),
    ).toEqual(['DB', 'NONE', 'BAD']);
  });
});

// ─── Reference mode ─────────────────────────────────────────────────────────────────────────

const REFERENCE: ServerReference = {
  node_id: 'reference',
  asset_id: 'asset-ref',
  version_id: 'version-ref',
  bucket: 'media-library',
  storage_path: 'brand/canvas-image-v2/referencia-producto-ffff.jpg',
  file_name: 'referencia-producto-ffff.jpg',
  mime_type: 'image/jpeg',
  sha256: 'f'.repeat(64),
  bytes: 40_000,
  width: 512,
  height: 512,
  pixels: {
    width: 512,
    height: 512,
    sha256: 'f'.repeat(64),
    luminance_std: 30,
    grid: grid(() => 128),
  },
};

describe('referenceProofGraph', () => {
  const { nodes, edges } = referenceProofGraph(REFERENCE);
  it('saves the visible brief, the product-typed reference and three wired shots', () => {
    expect(nodes.map((node) => `${node.id}:${node.type}`)).toEqual([
      'brief:note',
      'reference:image',
      'shot_1:nanoGen',
      'shot_2:nanoGen',
      'shot_3:nanoGen',
    ]);
    expect(nodes[0].data.content).toBe(REFERENCE_BRIEF.replaceAll('\n', '<br>'));
    expect(nodes[1].data).toMatchObject({
      assetVersionId: 'version-ref',
      referenceType: 'product',
      aspectRatio: '1:1',
    });
    expect(failing(savedShotChecks(nodes, REFERENCE_SHOTS))).toEqual([]);
    expect(failing(savedReferenceChecks(nodes, edges, REFERENCE))).toEqual([]);
  });
  it('describes the product by its reference and its hardware as positive invariants', () => {
    expect(new Set(REFERENCE_SHOTS.map((shot) => shot.prompt)).size).toBe(3);
    for (const shot of REFERENCE_SHOTS) {
      expect(shot.prompt).not.toContain('verde salvia mate');
      expect(shot.prompt).toContain('exactamente la botella de la imagen de referencia');
      expect(shot.prompt).toContain(HARDWARE_INVARIANTS);
      expect(shot.prompt).toContain('Usa la imagen de referencia solo para el objeto');
      expect(shot.prompt).toContain('Sin logotipos, sin texto');
    }
    expect(HARDWARE_INVARIANTS).toContain('un único cordón de algodón crudo');
    expect(HARDWARE_INVARIANTS).toContain('de cada lado de la tapa de bambú');
    expect(HARDWARE_INVARIANTS).toContain('forma un arco');
    expect(HARDWARE_INVARIANTS).toContain('un solo collarín plateado al ras');
    expect(REFERENCE_SHOTS.map((shot) => shot.label)).toEqual([
      'Hero: el producto de la referencia',
      'Cenital: el producto de la referencia',
      'Exterior: el producto de la referencia',
    ]);
    expect(REFERENCE_SHOTS[2].prompt).toContain('rodea con naturalidad el cuerpo de la botella');
  });
  it('never names hardware the product must not have', () => {
    for (const text of [...REFERENCE_SHOTS.map((shot) => shot.prompt), REFERENCE_BRIEF])
      expect(text).not.toMatch(PRIMING_HARDWARE);
    for (const primed of ['sin aros metálicos', 'dos anillas en D', 'un mosquetón', 'sin correas'])
      expect(primed).toMatch(PRIMING_HARDWARE);
  });
  it('directs an original hero, away from the reference scene, within the brand', () => {
    const hero = REFERENCE_SHOTS[0].prompt;
    for (const scene of [
      'Cámara baja',
      'tercio derecho',
      'plinto escalonado de terracota mate',
      'fondo liso verde salvia',
      'sombra diagonal',
      'El tercio izquierdo queda vacío',
    ])
      expect(hero).toContain(scene);
    for (const copied of ['piedra', 'losa', 'lino', 'tres cuartos'])
      expect(hero).not.toContain(copied);
  });
  it('flags a missing or extra wire, another version and an untyped reference', () => {
    expect(failing(savedReferenceChecks(nodes, edges.slice(1), REFERENCE))).toEqual([
      'saved room wires the reference into shot_1, and nothing else',
    ]);
    const extra = [...edges, { ...edges[1], id: 'x', source: 'brief', targetHandle: 'prompt' }];
    expect(failing(savedReferenceChecks(nodes, extra, REFERENCE))).toEqual([
      'saved room wires the reference into shot_2, and nothing else',
    ]);
    const retyped = nodes.map((node) =>
      node.id === 'reference'
        ? { ...node, data: { ...node.data, referenceType: 'default' } }
        : node,
    );
    expect(failing(savedReferenceChecks(retyped, edges, REFERENCE))).toHaveLength(1);
    expect(
      failing(savedReferenceChecks(nodes, edges, { ...REFERENCE, version_id: 'version-other' })),
    ).toHaveLength(1);
  });
  it('keeps the no-reference room exactly as it was', () => {
    expect(proofGraph().edges).toEqual([]);
    expect(failing(savedShotChecks(proofGraph().nodes))).toEqual([]);
    expect(failing(savedShotChecks(nodes))).toHaveLength(3);
  });
});

describe('parseBenchArgs', () => {
  it('accepts nothing, one normal absolute reference, --json, or both in any order', () => {
    expect(parseBenchArgs([])).toEqual({ mode: 'ok', reference: null, json: false });
    expect(parseBenchArgs(['--reference', '/tmp/r/shot_1.jpg'])).toEqual({
      mode: 'ok',
      reference: '/tmp/r/shot_1.jpg',
      json: false,
    });
    expect(parseBenchArgs(['--json'])).toEqual({ mode: 'ok', reference: null, json: true });
    for (const argv of [
      ['--json', '--reference', '/tmp/r.jpg'],
      ['--reference=/tmp/r.jpg', '--json'],
    ])
      expect(parseBenchArgs(argv)).toEqual({ mode: 'ok', reference: '/tmp/r.jpg', json: true });
  });
  it('refuses everything else', () => {
    for (const argv of [
      ['--reference', 'shot_1.jpg'],
      ['--reference', '/a/./b.jpg'],
      ['--reference'],
      ['--reference', '--json'],
      ['--reference=/a.jpg', '--reference=/b.jpg'],
      ['--json', '--json'],
      ['--json=true'],
      ['--json', '--apply'],
      ['--apply'],
    ])
      expect(parseBenchArgs(argv).mode).toBe('refused');
  });
});

describe('referenceFileRefusal', () => {
  const jpeg = (width: number, height: number) =>
    new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xc0,
      0x00,
      0x11,
      0x08,
      height >> 8,
      height & 0xff,
      width >> 8,
      width & 0xff,
      0,
      0,
      0,
    ]);
  it('accepts a regular decodable image', () => {
    expect(
      referenceFileRefusal({ isSymbolicLink: false, isFile: true, bytes: jpeg(512, 512) }),
    ).toBeNull();
  });
  it('refuses a link, a non-file, an empty or non-image file and an odd size', () => {
    const file = { isSymbolicLink: false, isFile: true, bytes: jpeg(512, 512) };
    expect(referenceFileRefusal({ ...file, isSymbolicLink: true })).toContain('symbolic link');
    expect(referenceFileRefusal({ ...file, isFile: false })).toContain('regular file');
    expect(referenceFileRefusal({ ...file, bytes: new Uint8Array() })).toContain('bytes');
    expect(referenceFileRefusal({ ...file, bytes: new Uint8Array([1, 2, 3, 4]) })).toContain(
      'JPEG',
    );
    expect(referenceFileRefusal({ ...file, bytes: jpeg(32, 512) })).toContain('64..4096');
  });
});

describe('referencePairing', () => {
  it('passes the same bytes or none on both sides, and fails a mismatch either way', () => {
    expect(referencePairing(null, null).ok).toBe(true);
    expect(referencePairing('f'.repeat(64), REFERENCE).ok).toBe(true);
    expect(referencePairing('e'.repeat(64), REFERENCE).ok).toBe(false);
    expect(referencePairing(null, REFERENCE).ok).toBe(false);
    expect(referencePairing('f'.repeat(64), null).ok).toBe(false);
  });
});

describe('reference receipts', () => {
  const generations = SHOT_IDS.map((node_id) => ({
    node_id,
    verdict: 'allowed',
    reference_count: 1,
    carries_filed_reference: true,
  }));
  const records = SHOT_IDS.map(() => ({ carries_reference: true, body_bytes: 70_000 }));
  it('passes when every call and request carried the filed reference', () => {
    expect(
      failing(
        referenceEvidenceChecks({ generations, inference_records: records, reference_reads: 3 }),
      ),
    ).toEqual([]);
  });
  it('fails a request without the bytes, a call without the reference and too few reads', () => {
    const verdicts = referenceEvidenceChecks({
      generations: [{ ...generations[0], carries_filed_reference: false }, ...generations.slice(1)],
      inference_records: [{ carries_reference: null }, ...records.slice(1)],
      reference_reads: 2,
    });
    expect(failing(verdicts)).toHaveLength(3);
  });
  it('checks the reference node is untouched', () => {
    const { nodes } = referenceProofGraph(REFERENCE);
    expect(referenceUnchangedCheck(nodes, REFERENCE).ok).toBe(true);
    expect(referenceUnchangedCheck(nodes, { ...REFERENCE, version_id: 'v2' }).ok).toBe(false);
  });
  it('fails an output that is the reference passed through', () => {
    const distinct = [
      shot(
        'shot_1',
        'a',
        grid((i) => i % 256),
      ),
      shot(
        'shot_2',
        'b',
        grid((i) => 255 - (i % 256)),
      ),
      shot(
        'shot_3',
        'c',
        grid((i) => (i * 7) % 256),
      ),
    ];
    expect(failing(pixelChecks(distinct, REFERENCE.pixels))).toEqual([]);
    const copy = shot(
      'shot_2',
      REFERENCE.sha256,
      grid(() => 128),
    );
    expect(failing(pixelChecks([distinct[0], copy, distinct[2]], REFERENCE.pixels))).toContain(
      'shot_2: a new image, not a copy of the reference',
    );
  });
});
