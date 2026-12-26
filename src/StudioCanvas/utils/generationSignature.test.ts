import { describe, expect, it } from 'bun:test';
import {
  NANO_GEN_SIGNATURE_FIELDS,
  STUDIO_NODE_TYPES,
  VIDEO_GENERATOR_SIGNATURE_FIELDS,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import { computeGenerationSignature } from './generationSignature';

const nano = (id: string, data: Record<string, unknown>): StudioNode => ({
  id,
  position: { x: 0, y: 0 },
  type: 'nanoGen',
  data: { model: 'nano-banana', positivePrompt: 'a prompt', ...data },
});

const lookup = (...nodes: StudioNode[]) => new Map(nodes.map((n) => [n.id, n]));

describe('computeGenerationSignature', () => {
  it('is stable across calls with identical inputs', () => {
    const node = nano('n', {});
    const a = computeGenerationSignature(node, [], lookup(node));
    const b = computeGenerationSignature(node, [], lookup(node));
    expect(a).toBe(b);
    expect(a.startsWith('sig2:')).toBe(true);
  });

  it('changes when a generation setting changes (prompt, model)', () => {
    const base = nano('n', {});
    const prompt = nano('n', { positivePrompt: 'different' });
    const model = nano('n', { model: 'nano-banana-pro' });
    const sig = (node: StudioNode) => computeGenerationSignature(node, [], lookup(node));
    expect(sig(base)).not.toBe(sig(prompt));
    expect(sig(base)).not.toBe(sig(model));
  });

  it('preserves the spoken order of lip-sync speaker assignments', () => {
    const ab: StudioNode = { id: 'ls', type: 'lipSync', position: { x: 0, y: 0 }, data: { turnSpeakers: [0, 1] } };
    const ba: StudioNode = { ...ab, data: { turnSpeakers: [1, 0] } };
    expect(computeGenerationSignature(ab, [], lookup(ab))).not.toBe(computeGenerationSignature(ba, [], lookup(ba)));
  });

  it('treats skillIds as an order-independent set', () => {
    const ab = nano('n', { skillIds: ['a', 'b'] });
    const ba = nano('n', { skillIds: ['b', 'a'] });
    const abc = nano('n', { skillIds: ['a', 'b', 'c'] });
    const sig = (node: StudioNode) => computeGenerationSignature(node, [], lookup(node));
    expect(sig(ab)).toBe(sig(ba));
    expect(sig(ab)).not.toBe(sig(abc));
  });

  it('changes when negative prompt or brand-book grounding changes', () => {
    const base = nano('n', { negativePrompt: 'text', brandBookPieces: ['colors'] });
    const negative = nano('n', { negativePrompt: 'watermark', brandBookPieces: ['colors'] });
    const brand = nano('n', { negativePrompt: 'text', brandBookPieces: ['typography'] });
    const sig = (node: StudioNode) => computeGenerationSignature(node, [], lookup(node));
    expect(sig(base)).not.toBe(sig(negative));
    expect(sig(base)).not.toBe(sig(brand));
  });

  it('changes when the input wiring changes (different source / rewire)', () => {
    const target = nano('t', {});
    const srcA = nano('a', {});
    const srcB = nano('b', {});
    const edgeFromA: Edge[] = [
      { id: 'e', source: 'a', sourceHandle: 'image', target: 't', targetHandle: 'ref-image' },
    ];
    const edgeFromB: Edge[] = [
      { id: 'e', source: 'b', sourceHandle: 'image', target: 't', targetHandle: 'ref-image' },
    ];
    const sigA = computeGenerationSignature(target, edgeFromA, lookup(target, srcA, srcB));
    const sigB = computeGenerationSignature(target, edgeFromB, lookup(target, srcA, srcB));
    const sigNone = computeGenerationSignature(target, [], lookup(target));
    expect(sigA).not.toBe(sigB);
    expect(sigA).not.toBe(sigNone);
  });

  it('folds the value of a connected text source into the signature', () => {
    const target = nano('t', {});
    const strOld: StudioNode = {
      id: 's',
      position: { x: 0, y: 0 },
      type: 'string',
      data: { value: 'old text' },
    };
    const strNew: StudioNode = {
      id: 's',
      position: { x: 0, y: 0 },
      type: 'string',
      data: { value: 'new text' },
    };
    const edges: Edge[] = [
      { id: 'e', source: 's', sourceHandle: 'text', target: 't', targetHandle: 'prompt' },
    ];
    const sigOld = computeGenerationSignature(target, edges, lookup(target, strOld));
    const sigNew = computeGenerationSignature(target, edges, lookup(target, strNew));
    expect(sigOld).not.toBe(sigNew);
  });

  it("is unchanged when only an upstream media source's output changes (cascade handles that, not the signature)", () => {
    const target = nano('t', {});
    const srcContentA: StudioNode = nano('a', { generatedImage: 'data:image/png;base64,AAAA' });
    const srcContentB: StudioNode = nano('a', { generatedImage: 'data:image/png;base64,BBBB' });
    const edges: Edge[] = [
      { id: 'e', source: 'a', sourceHandle: 'image', target: 't', targetHandle: 'ref-image' },
    ];
    const sigA = computeGenerationSignature(target, edges, lookup(target, srcContentA));
    const sigB = computeGenerationSignature(target, edges, lookup(target, srcContentB));
    expect(sigA).toBe(sigB);
  });

  it('changes when a media node keeps its id but points at a different durable asset', () => {
    const target = nano('t', {});
    const refA: StudioNode = {
      id: 'ref',
      type: 'image',
      position: { x: 0, y: 0 },
      data: { assetId: 'asset-a' },
    };
    const refB: StudioNode = {
      id: 'ref',
      type: 'image',
      position: { x: 0, y: 0 },
      data: { assetId: 'asset-b' },
    };
    const edges: Edge[] = [
      { id: 'e', source: 'ref', sourceHandle: 'image', target: 't', targetHandle: 'ref-image' },
    ];
    expect(computeGenerationSignature(target, edges, lookup(target, refA))).not.toBe(
      computeGenerationSignature(target, edges, lookup(target, refB)),
    );
  });
});

// ---------------------------------------------------------------------------
// The sig2 recipe pin
// ---------------------------------------------------------------------------
//
// The signature is `field=value` joined IN LIST ORDER. Change the order or the
// membership and the string matches nothing stored on any existing node, so every
// nanoGen on every saved canvas reads as stale and regenerates on the next Run — bug
// #221, at real generation cost across every brand at once.
//
// sig2 is now DERIVED from the contracts registry rather than transcribed here, so this
// is the assertion that keeps the derivation honest. It replaces the regex scrape in
// `packages/contracts/src/ai-studio/node-registry.test.ts`, which read this file's
// source looking for a literal `nanoGen: [ … ]` array — a literal that no longer
// exists, so that check now warn-skips and must be retired.
describe('sig2 recipes are the registry recipes', () => {
  // The `field=value` run between the type and the refs; empty when the type signs no
  // own settings.
  const ownFieldsOf = (type: string): string => {
    const node = { id: 'x', position: { x: 0, y: 0 }, type, data: {} } as StudioNode;
    const signature = computeGenerationSignature(node, [], lookup(node));
    return signature.slice(`sig2:${type}|`.length, signature.indexOf('|refs('));
  };

  it('gives nanoGen the registry recipe, in order', () => {
    const node = nano('n', {});
    const signature = computeGenerationSignature(node, [], lookup(node));
    const own = signature.slice('sig2:nanoGen|'.length, signature.indexOf('|refs('));
    expect(own.split('|').map((pair) => pair.split('=')[0])).toEqual([
      ...NANO_GEN_SIGNATURE_FIELDS,
    ]);
  });

  it('gives every video generator the shared registry recipe, in order', () => {
    for (const type of ['videoGen', 'veoDirector', 'veoFast'] as const) {
      const node: StudioNode = { id: 'v', position: { x: 0, y: 0 }, type, data: {} };
      const signature = computeGenerationSignature(node, [], lookup(node));
      const own = signature.slice(`sig2:${type}|`.length, signature.indexOf('|refs('));
      expect(own.split('|').map((pair) => pair.split('=')[0])).toEqual([
        ...VIDEO_GENERATOR_SIGNATURE_FIELDS,
      ]);
    }
  });

  it('signs own fields for exactly the types the registry gives signatureFields', () => {
    // The guard against quietly signing a Canvas V3 type's own settings: staleness for a
    // router or a batch is a different question, and answering it here by accident would
    // reuse a stale output.
    const tracked = STUDIO_NODE_TYPES.filter((type) => ownFieldsOf(type) !== '');
    expect([...tracked].sort()).toEqual([
      'action',
      'fastCut',
      'lipSync',
      'nanoGen',
      'veoDirector',
      'veoFast',
      'videoGen',
    ]);
  });

  it('leaves the Canvas V3 types and special media nodes unsigned', () => {
    for (const type of [
      'router',
      'batch',
      'export',
      'layerEditor',
      'extendVideo',
      'timelineEditor',
      'image',
    ] as const) {
      expect(ownFieldsOf(type), type).toBe('');
    }
  });

  it('changes an action signature when its operation or config changes', () => {
    const action = (actionId: string, config: Record<string, unknown>): StudioNode => ({
      id: 'a',
      position: { x: 0, y: 0 },
      type: 'action',
      data: { actionId, config },
    });
    const base = action('image.flip', { horizontal: true });
    expect(computeGenerationSignature(base, [], lookup(base))).not.toBe(
      computeGenerationSignature(action('image.rotate', { horizontal: true }), [], lookup(base)),
    );
    expect(computeGenerationSignature(base, [], lookup(base))).not.toBe(
      computeGenerationSignature(action('image.flip', { horizontal: false }), [], lookup(base)),
    );
  });
});

// ---------------------------------------------------------------------------
// The brand-scope segment of a video signature
// ---------------------------------------------------------------------------
//
// A video generator's brand scope is not in its positional recipe (a new member would re-key
// every saved clip), so it is signed as an optional trailing `|brand(…)` segment — present
// only when the EFFECTIVE scope differs from the Canvas default the server run applies.
describe('video brand scope', () => {
  const video = (type: StudioNode['type'], data: Record<string, unknown>): StudioNode =>
    ({ id: 'v', position: { x: 0, y: 0 }, type, data }) as StudioNode;
  const sig = (node: StudioNode, edges: Edge[] = [], ...others: StudioNode[]) =>
    computeGenerationSignature(node, edges, lookup(node, ...others));
  const clip = { prompt: 'a dog runs', model: 'veo-3.1-generate-preview', aspectRatio: '9:16', durationSeconds: 8 };
  const ALL = 'colors,typography,voice,imagery,personality,audience,logo';

  it('keeps the exact legacy sig2 bytes for an unscoped video and Omni clip', () => {
    expect(sig(video('videoGen', clip))).toBe(
      'sig2:videoGen|prompt=a dog runs|negativePrompt=|model=veo-3.1-generate-preview|enhancePrompt=|skillIds=|aspectRatio=9:16|resolution=|durationSeconds=8|referenceMode=|refs()',
    );
    expect(sig(video('omniGen', { prompt: 'a dog runs' }))).toBe('sig2:omniGen||refs()');
    const text: StudioNode = { id: 's', position: { x: 0, y: 0 }, type: 'string', data: { value: 'hello' } };
    const wire: Edge[] = [{ id: 'e', source: 's', sourceHandle: 'text', target: 'v', targetHandle: 'prompt' }];
    expect(sig(video('veoFast', {}), wire, text)).toBe(
      'sig2:veoFast|prompt=|negativePrompt=|model=|enhancePrompt=|skillIds=|aspectRatio=|resolution=|durationSeconds=|referenceMode=|refs(text>prompt:text=hello)',
    );
  });

  it('keeps legacy bytes for the default (light) scope, however it is spelled', () => {
    const legacy = sig(video('videoGen', clip));
    expect(sig(video('videoGen', { ...clip, brandBookPieces: ['colors', 'imagery'] }))).toBe(legacy);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: ['imagery', 'colors'] }))).toBe(legacy);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: undefined }))).toBe(legacy);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: null }))).toBe(legacy);
  });

  it('reads an invalid scope as no preference, as the server run does', () => {
    const legacy = sig(video('videoGen', clip));
    expect(sig(video('videoGen', { ...clip, brandBookPieces: ['colors', 'sparkles'] }))).toBe(legacy);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: 'full' }))).toBe(legacy);
  });

  it('appends one deterministic segment for strict, off and a custom scope', () => {
    const legacy = sig(video('videoGen', clip));
    expect(sig(video('videoGen', { ...clip, brandBookPieces: ['full'] }))).toBe(`${legacy}|brand(${ALL})`);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: [] }))).toBe(`${legacy}|brand()`);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: ['logo', 'colors'] }))).toBe(
      `${legacy}|brand(colors,logo)`,
    );
    expect(sig(video('omniGen', { brandBookPieces: ['full'] }))).toBe(`sig2:omniGen||refs()|brand(${ALL})`);
  });

  it('signs equivalent selections alike: full and every concrete piece are one strict scope', () => {
    const strict = sig(video('videoGen', { ...clip, brandBookPieces: ['full'] }));
    const spelled = ALL.split(',').reverse();
    expect(sig(video('videoGen', { ...clip, brandBookPieces: spelled }))).toBe(strict);
    expect(sig(video('videoGen', { ...clip, brandBookPieces: ['full', 'colors'] }))).toBe(strict);
  });

  it('invalidates a clip whose scope was changed or removed after it generated', () => {
    for (const type of ['videoGen', 'veoDirector', 'veoFast', 'omniGen'] as const) {
      const legacy = sig(video(type, clip));
      const strict = sig(video(type, { ...clip, brandBookPieces: ['full'] }));
      const off = sig(video(type, { ...clip, brandBookPieces: [] }));
      const custom = sig(video(type, { ...clip, brandBookPieces: ['colors', 'logo'] }));
      expect(new Set([legacy, strict, off, custom]).size, type).toBe(4);
      // Removing a stamped scope returns to the legacy bytes, which no longer match the stamp.
      expect(sig(video(type, clip))).not.toBe(strict);
      expect(sig(video(type, { ...clip, brandBookPieces: ['colors', 'imagery'] }))).not.toBe(off);
    }
  });

  it('still lets every other setting override the signature beside a scope', () => {
    const scoped = { ...clip, brandBookPieces: ['full'] };
    const base = sig(video('videoGen', scoped));
    expect(sig(video('videoGen', { ...scoped, prompt: 'a cat runs' }))).not.toBe(base);
    expect(sig(video('videoGen', { ...scoped, durationSeconds: 4 }))).not.toBe(base);
    expect(base.endsWith(`|brand(${ALL})`)).toBe(true);
  });

  it('leaves the nanoGen signature byte-for-byte as before (brand scope stays positional)', () => {
    const image = nano('n', { brandBookPieces: ['full'] });
    expect(sig(image)).toBe(
      'sig2:nanoGen|positivePrompt=a prompt|negativePrompt=|model=nano-banana|aspectRatio=|imageSize=|stylePreset=|skillIds=|seed=|steps=|guidance=|scheduler=|promptEnhancement=|brandBookPieces=full|refs()',
    );
    expect(sig(nano('n', {}))).not.toContain('|brand(');
  });

  it('adds no segment to types without a brand scope, even when the field is present', () => {
    const lip: StudioNode = { id: 'l', position: { x: 0, y: 0 }, type: 'lipSync', data: { brandBookPieces: ['full'] } };
    expect(sig(lip)).not.toContain('|brand(');
  });
});
