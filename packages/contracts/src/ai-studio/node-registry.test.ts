import { describe, expect, it } from 'bun:test';

import {
  BRAND_SCOPE_SIGNATURE_TYPES,
  NANO_GEN_SIGNATURE_FIELDS,
  STUDIO_MEDIA_NODE_TYPES,
  STUDIO_NODE_CATEGORY_ORDER,
  STUDIO_NODE_REGISTRY,
  STUDIO_PUBLISHER_NODE_KINDS,
  STUDIO_RUNNABLE_NODE_TYPES,
  studioNodeDefinition,
  studioNodeTypesWhere,
  VIDEO_GENERATOR_SIGNATURE_FIELDS,
} from './node-registry';
import { STUDIO_NODE_TYPES, type StudioNodeType } from './workflow-graph';

const sorted = (values: Iterable<string>) => [...values].sort();

describe('STUDIO_NODE_REGISTRY', () => {
  // `satisfies Record<StudioNodeType, …>` already fails the typecheck in both directions.
  // This is the runtime mirror, because `bun test` does not typecheck and a registry that
  // silently lost a key would take every derived set down with it.
  it('describes every node type, and nothing that is not one', () => {
    expect(sorted(Object.keys(STUDIO_NODE_REGISTRY))).toEqual(sorted(STUDIO_NODE_TYPES));
  });

  it('says something real about each type', () => {
    for (const type of STUDIO_NODE_TYPES) {
      const definition = studioNodeDefinition(type);
      expect(definition.label.length, `${type} label`).toBeGreaterThan(0);
      expect(definition.description.length, `${type} description`).toBeGreaterThan(0);
      // The purpose is rendered verbatim into the agent prompt. A placeholder here is a
      // node the model does not understand. The floor is low because some of the shipped
      // sentences really are that short ("image generator") and accurate — this catches an
      // empty or stub entry, not terseness.
      expect(definition.purpose.length, `${type} purpose`).toBeGreaterThan(10);
      expect(STUDIO_NODE_CATEGORY_ORDER).toContain(definition.category);
    }
  });

  it('cannot claim to make media without being runnable', () => {
    for (const type of STUDIO_NODE_TYPES) {
      const definition = studioNodeDefinition(type);
      if (definition.producesMedia) expect(definition.runnable, `${type}`).toBe(true);
    }
  });

  // A `sink` is a terminal DELIVERY HANDOFF: a run walks up to it and deliberately does
  // not execute it, because publishing is gated on a human confirmation. Anything both
  // runnable and a sink would publish itself on Run.
  it('never marks a delivery handoff runnable', () => {
    for (const type of STUDIO_NODE_TYPES) {
      const definition = studioNodeDefinition(type);
      if (definition.sink) expect(definition.runnable, `${type}`).toBe(false);
    }
  });

  it('leaves export out of the publisher handoffs even though it is terminal', () => {
    expect(studioNodeDefinition('export').sink).toBeUndefined();
    expect(studioNodeDefinition('export').runnable).toBe(true);
  });
});

describe('derived sets', () => {
  // Pinned to exact membership, not "contains": these three sets REPLACE three
  // hand-maintained copies in the Frontend that had already drifted apart from each
  // other, and the whole point of the registry is that they cannot drift again.
  it('replaces MEDIA_NODE_TYPES exactly', () => {
    expect(sorted(STUDIO_MEDIA_NODE_TYPES)).toEqual([
      'action',
      'apiRender',
      'extendVideo',
      'fastCut',
      'frameExtract',
      'hyperframesAgent',
      'instagramPull',
      'layerEditor',
      'lipSync',
      'nanoGen',
      'omniGen',
      'sequence',
      'timelineEditor',
      'unsplashSearch',
      'veoDirector',
      'veoFast',
      'videoGen',
    ]);
  });

  it('replaces RUNNABLE_NODE_TYPES, including the three types it was missing', () => {
    expect(sorted(STUDIO_RUNNABLE_NODE_TYPES)).toEqual([
      'action',
      'apiRender',
      'batch',
      'direction',
      'export',
      'extendVideo',
      'fastCut',
      // omniGen / hyperframesAgent / frameExtract produced media and were executed, but
      // canvasRunRequests' copy left them out, so an MCP run summary never mentioned them.
      'frameExtract',
      'hyperframesAgent',
      'instagramPull',
      'layerEditor',
      'lipSync',
      'nanoGen',
      'omniGen',
      'pipeline',
      'plannerDraft',
      'router',
      'sequence',
      'string',
      'timelineEditor',
      'unsplashSearch',
      'veoDirector',
      'veoFast',
      'videoDecode',
      'videoGen',
    ]);
  });

  it('replaces PUBLISHER_NODE_KINDS exactly', () => {
    expect(STUDIO_PUBLISHER_NODE_KINDS).toEqual({
      organicPublish: 'organic',
      paidPublisher: 'paid',
    });
  });

  it('derives any other set from the same source', () => {
    const images = studioNodeTypesWhere((definition) => definition.category === 'image');
    expect(images.has('nanoGen')).toBe(true);
    expect(images.has('element')).toBe(true);
    expect(images.has('videoGen')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The generation-signature pin
// ---------------------------------------------------------------------------
//
// The signature is `field=value` joined IN LIST ORDER. Change the order or the
// membership and the string no longer matches what is stored on any existing node, so
// every nanoGen on every saved canvas reads as stale and regenerates on the next Run —
// that is bug #221, and it costs real generation credits across every brand at once.
//
// So this is pinned against the literal transcribed below. The Frontend's
// OWN_FIELDS_BY_TYPE is now DERIVED from this registry (sig2), and its resolver
// tests assert that derivation — a source-scrape cross-check here would only ever
// re-find the frozen sig1 literal, which is why the old one was retired.

describe('generation signature recipes', () => {
  it('pins the nanoGen recipe to the transcribed Frontend literal, in order', () => {
    expect([...NANO_GEN_SIGNATURE_FIELDS]).toEqual([
      'positivePrompt',
      'negativePrompt',
      'model',
      'aspectRatio',
      'imageSize',
      'stylePreset',
      'skillIds',
      'seed',
      'steps',
      'guidance',
      'scheduler',
      'promptEnhancement',
      'brandBookPieces',
    ]);
    expect(studioNodeDefinition('nanoGen').signatureFields).toEqual(NANO_GEN_SIGNATURE_FIELDS);
  });

  it('gives generators and actions their exact recipes, and only tracked types one', () => {
    for (const type of ['videoGen', 'veoDirector', 'veoFast'] as const) {
      expect(studioNodeDefinition(type).signatureFields).toEqual(VIDEO_GENERATOR_SIGNATURE_FIELDS);
    }
    expect(studioNodeDefinition('action').signatureFields).toEqual(['actionId', 'config']);
    expect(studioNodeDefinition('lipSync').signatureFields).toEqual([
      'model',
      'resolution',
      'turnSpeakers',
    ]);
    const tracked = STUDIO_NODE_TYPES.filter(
      (type: StudioNodeType) => studioNodeDefinition(type).signatureFields !== undefined,
    );
    expect(sorted(tracked)).toEqual([
      'action',
      'fastCut',
      'lipSync',
      'nanoGen',
      'veoDirector',
      'veoFast',
      'videoGen',
    ]);
  });
});

describe('brand-scope signature segment', () => {
  // The video generators sign their brand scope as an optional trailing segment, never as a
  // recipe member: a new member would re-key every saved clip. nanoGen already signs it
  // positionally, so a second segment there would re-key every saved image instead.
  it('covers the video generators and Omni, never nanoGen', () => {
    expect([...BRAND_SCOPE_SIGNATURE_TYPES]).toEqual(['videoGen', 'veoDirector', 'veoFast', 'omniGen']);
    expect(BRAND_SCOPE_SIGNATURE_TYPES).not.toContain('nanoGen' as never);
  });

  it('leaves every positional recipe without brandBookPieces except nanoGen', () => {
    for (const type of BRAND_SCOPE_SIGNATURE_TYPES) {
      expect(studioNodeDefinition(type).signatureFields ?? [], type).not.toContain('brandBookPieces');
    }
    expect(studioNodeDefinition('omniGen').signatureFields).toBeUndefined();
    expect(NANO_GEN_SIGNATURE_FIELDS.at(-1)).toBe('brandBookPieces');
  });
});

describe('fastCut', () => {
  it('is a runnable video node that makes media and is never a handoff', () => {
    const definition = studioNodeDefinition('fastCut');
    expect(definition).toMatchObject({ category: 'video', runnable: true, producesMedia: true });
    expect(definition.sink).toBeUndefined();
    expect(STUDIO_RUNNABLE_NODE_TYPES.has('fastCut')).toBe(true);
    expect(STUDIO_MEDIA_NODE_TYPES.has('fastCut')).toBe(true);
    expect(definition.signatureFields).toEqual(['pacing', 'rung', 'bars', 'transients']);
  });
});

describe('note vocabulary', () => {
  it('names the field the Canvas renders, so an agent writes what a person sees', () => {
    expect(studioNodeDefinition('note').purpose).toContain('`data.content`');
    expect(studioNodeDefinition('note').signatureFields).toBeUndefined();
  });
});
