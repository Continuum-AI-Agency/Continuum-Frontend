import { describe, expect, it } from 'bun:test';
import {
  API_RENDER_ADVISORIES_V2_PROFILE,
  API_RENDER_DESTINATIONS_ROUTE,
  API_RENDER_DRAFT_DOCUMENTS_MAX,
  API_RENDER_DRAFT_MEDIA_MAX,
  API_RENDER_MEDIA_LIST_MAX,
  apiRenderApprovalSummarySchema,
  apiRenderBatchPreflightRequestSchema,
  apiRenderBatchPreflightResponseSchema,
  apiRenderCreateDeliveryDestinationRequestSchema,
  apiRenderDeliveryDestinationsResponseSchema,
  apiRenderDeliveryTargetSchema,
  apiRenderDestinationRoute,
  apiRenderDraftSourcesStatusRequestSchema,
  apiRenderJobListQuerySchema,
  apiRenderJobSchema,
  apiRenderPreflightRequestSchema,
  apiRenderPreflightResponseSchema,
  apiRenderSlackChannelListResponseSchema,
  apiRenderSuggestRowsRequestSchema,
  apiRenderTemplateContractSchema,
  apiRenderTemplateSummarySchema,
  apiRenderVariableKeySchema,
  clipRequirement,
  compactEncodeBlock,
  effectiveRenderValues,
  encodeContainerOf,
  encodeSettingsSchema,
  expandLinkedValues,
  mergeEncodeSettings,
  renderProfileIncludes,
  renderProfileOf,
  WATERMARK_LOGO_VARIABLE_KEY,
} from './api-renders';
import {
  createForgeRenderSetRequestSchema,
  forgeRenderSetSchema,
  forgeRenderSetSettingsSchema,
} from './forge-render-sets';
import {
  getAllowedTargetHandles,
  getTargetHandleConnectionLimit,
  isValidConnection,
} from './workflow-graph';

describe('which response profile an Accept header asks for', () => {
  it.each([
    [undefined, 'legacy'],
    ['', 'legacy'],
    ['application/json', 'legacy'],
    ['*/*', 'legacy'],
    ['application/json; profile="render-advisories-v3"', 'legacy'],
    ['application/json; profile="render-font-override-v1"', 'font-override-v1'],
    ['application/json; profile="render-advisories-v1"', 'advisories-v1'],
    ['application/json; profile="render-advisories-v2"', 'advisories-v2'],
    // The highest profile named wins, whatever the order.
    [
      'application/json; profile="render-advisories-v1", application/json; profile="render-advisories-v2"',
      'advisories-v2',
    ],
  ] as const)('%p is %p', (accept, profile) => {
    expect(renderProfileOf(accept)).toBe(profile);
  });

  it('names its constants the way the server matches them', () => {
    expect(API_RENDER_ADVISORIES_V2_PROFILE).toBe('render-advisories-v2');
    expect(renderProfileOf(`application/json; profile="${API_RENDER_ADVISORIES_V2_PROFILE}"`)).toBe(
      'advisories-v2',
    );
  });

  it('each profile includes every lower one, and nothing higher', () => {
    expect(renderProfileIncludes('advisories-v2', 'advisories-v1')).toBe(true);
    expect(renderProfileIncludes('advisories-v2', 'font-override-v1')).toBe(true);
    expect(renderProfileIncludes('advisories-v1', 'font-override-v1')).toBe(true);
    expect(renderProfileIncludes('font-override-v1', 'legacy')).toBe(true);
    expect(renderProfileIncludes('advisories-v1', 'advisories-v2')).toBe(false);
    expect(renderProfileIncludes('legacy', 'font-override-v1')).toBe(false);
  });
});

describe('API render contracts', () => {
  it('drafts from a file without a brief but refuses an empty source', () => {
    const base = {
      brandId: '00000000-0000-4000-8000-000000000001',
      templateKey: 'agencia-hero',
      contractHash: 'contract-1',
      prompt: '',
      autoCount: true,
    };
    expect(apiRenderSuggestRowsRequestSchema.safeParse(base).success).toBe(false);
    expect(
      apiRenderSuggestRowsRequestSchema.safeParse({
        ...base,
        documentIds: ['00000000-0000-4000-8000-000000000002'],
      }).success,
    ).toBe(true);
  });

  it('accepts larger source folders within the draft budget', () => {
    expect(API_RENDER_DRAFT_DOCUMENTS_MAX).toBe(40);
    expect(API_RENDER_DRAFT_MEDIA_MAX).toBe(40);
    const ids = (count: number) =>
      Array.from(
        { length: count },
        (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      );
    const base = {
      brandId: '00000000-0000-4000-8000-000000000001',
      templateKey: 'agencia-hero',
      contractHash: 'contract-1',
      prompt: '',
    };
    expect(
      apiRenderSuggestRowsRequestSchema.safeParse({
        ...base,
        documentIds: ids(API_RENDER_DRAFT_DOCUMENTS_MAX),
        mediaAssetIds: ids(API_RENDER_DRAFT_MEDIA_MAX),
      }).success,
    ).toBe(true);
    expect(
      apiRenderDraftSourcesStatusRequestSchema.safeParse({
        brandId: base.brandId,
        documentIds: ids(API_RENDER_DRAFT_DOCUMENTS_MAX),
      }).success,
    ).toBe(true);
    expect(
      apiRenderSuggestRowsRequestSchema.safeParse({
        ...base,
        documentIds: ids(API_RENDER_DRAFT_DOCUMENTS_MAX + 1),
      }).success,
    ).toBe(false);
  });

  it('accepts stable public aliases and version-pinned image inputs', () => {
    const request = apiRenderPreflightRequestSchema.parse({
      brandId: '00000000-0000-4000-8000-000000000001',
      templateKey: 'agencia-hero',
      contractHash: 'contract-1',
      variables: {
        hero_image: {
          assetId: '00000000-0000-4000-8000-000000000002',
          versionId: '00000000-0000-4000-8000-000000000003',
        },
      },
      delivery: {
        adAccountId: '123',
        campaignId: '456',
        adsetId: '789',
      },
    });

    expect(request.variables.hero_image).toEqual({
      assetId: '00000000-0000-4000-8000-000000000002',
      versionId: '00000000-0000-4000-8000-000000000003',
    });
  });

  it('refuses physical render field names in the public contract', () => {
    const result = apiRenderTemplateContractSchema.safeParse({
      template: {
        key: 'agencia-hero',
        name: 'Agencia Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Parsed_app',
        contractVersion: '1',
        contractHash: 'hash',
        contractSource: 'legacy_reflection',
        outputKinds: ['image'],
        variableCount: 1,
        previewUrl: null,
        updatedAt: null,
      },
      variables: [
        {
          key: 'f_deadbeef',
          label: 'Hero image',
          kind: 'image',
          required: true,
          multiple: false,
          accept: ['image/*'],
          options: [],
          description: null,
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  // The reserved key is the whole handshake with template-forge. If this string
  // drifts, a template's watermark slot silently becomes an ordinary caller input
  // that nobody fills — a render with a blank logo, not an error.
  it('names the reserved watermark key as a legal public variable key', () => {
    expect(WATERMARK_LOGO_VARIABLE_KEY).toBe('watermark_logo');
    expect(apiRenderVariableKeySchema.safeParse(WATERMARK_LOGO_VARIABLE_KEY).success).toBe(true);
  });

  it('reads a variable from a server too old to mark reserved as caller-supplied', () => {
    const contract = apiRenderTemplateContractSchema.parse({
      template: {
        key: 'agencia-hero',
        name: 'Agencia Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Parsed_app',
        contractVersion: '1',
        contractHash: 'hash',
        contractSource: 'legacy_reflection',
        outputKinds: ['image'],
        variableCount: 1,
        previewUrl: null,
        updatedAt: null,
      },
      variables: [
        {
          key: 'hero_image',
          label: 'Hero image',
          kind: 'image',
          required: true,
          multiple: false,
          accept: ['image/*'],
          options: [],
          description: null,
        },
      ],
    });
    // Defaulting to false is the safe direction: an unknown variable is one the
    // caller must fill, never one a client silently hides from the user.
    expect(contract.variables[0]?.reserved).toBe(false);
  });

  it('carries the frozen watermark pin, and defaults it to null on an older response', () => {
    const base = {
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template: {
        key: 'agencia-hero',
        name: 'Agencia Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Parsed_app',
        contractVersion: '1',
        contractHash: 'hash',
        contractSource: 'legacy_reflection' as const,
        outputKinds: ['image' as const],
        variableCount: 1,
        previewUrl: null,
        updatedAt: null,
      },
      target: null,
      inputKeys: ['watermark_logo'],
      effects: 'none' as const,
    };

    expect(apiRenderPreflightResponseSchema.parse(base).watermarkLogo).toBeNull();

    const pinned = apiRenderPreflightResponseSchema.parse({
      ...base,
      watermarkLogo: {
        assetId: '00000000-0000-4000-8000-000000000004',
        versionId: '00000000-0000-4000-8000-000000000005',
      },
    });
    expect(pinned.watermarkLogo).toEqual({
      assetId: '00000000-0000-4000-8000-000000000004',
      versionId: '00000000-0000-4000-8000-000000000005',
    });
  });

  // A server too old to say who draws the row is the fleet; a vendored client must still parse it.
  it('reads the engine the preflight signed, and defaults an unsaid one to the fleet', () => {
    const base = {
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template: {
        key: 'agencia-hero',
        name: 'Agencia Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Parsed_app',
        contractVersion: '1',
        contractHash: 'hash',
        contractSource: 'template_forge' as const,
        outputKinds: ['image' as const],
        variableCount: 1,
        previewUrl: null,
        updatedAt: null,
      },
      target: null,
      inputKeys: [],
      effects: 'none' as const,
    };
    expect(apiRenderPreflightResponseSchema.parse(base).engine).toBe('fleet');
    expect(apiRenderPreflightResponseSchema.parse({ ...base, engine: 'paint' }).engine).toBe(
      'paint',
    );
    expect(apiRenderPreflightResponseSchema.safeParse({ ...base, engine: 'crayon' }).success).toBe(
      false,
    );

    const { inputKeys: _inputKeys, ...batchBase } = base;
    const batch = {
      ...batchBase,
      batchId: '00000000-0000-4000-8000-000000000001',
      records: [{ label: 'Home vs. Away', inputKeys: ['draw_bet'], engine: 'fleet' }],
    };
    for (const engine of ['fleet', 'paint', 'micro', 'web']) {
      expect(
        apiRenderBatchPreflightResponseSchema.parse({
          ...batch,
          records: [{ ...batch.records[0], engine }],
        }).records[0]?.engine,
      ).toBe(engine);
    }
    expect(
      apiRenderBatchPreflightResponseSchema.parse({
        ...batch,
        records: [{ label: 'Legacy response', inputKeys: [] }],
      }).records[0]?.engine,
    ).toBe('fleet');
    expect(
      apiRenderBatchPreflightResponseSchema.safeParse({
        ...batch,
        records: [{ ...batch.records[0], engine: 'crayon' }],
      }).success,
    ).toBe(false);
  });

  // A URL in the pin slot is the exact failure this feature exists to prevent: it
  // parses as "a value was frozen" while being a thing that expires.
  it('refuses a URL where the watermark pin belongs', () => {
    const result = apiRenderPreflightResponseSchema.safeParse({
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template: {
        key: 'agencia-hero',
        name: 'Agencia Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Parsed_app',
        contractVersion: '1',
        contractHash: 'hash',
        contractSource: 'legacy_reflection',
        outputKinds: ['image'],
        variableCount: 1,
        previewUrl: null,
        updatedAt: null,
      },
      target: null,
      inputKeys: [],
      effects: 'none',
      watermarkLogo: 'https://cdn.example.com/logo.png',
    });
    expect(result.success).toBe(false);
  });

  it('derives version-pinned media handles from the selected template contract', () => {
    const node = {
      id: 'render-1',
      type: 'apiRender',
      data: {
        variableDefinitions: [
          { key: 'hero_image', kind: 'image' },
          { key: 'headline', kind: 'text' },
          { key: 'end_card', kind: 'video' },
        ],
      },
    };
    expect(getAllowedTargetHandles(node)).toEqual([
      'variable-hero_image',
      'variable-headline',
      'variable-end_card',
    ]);
    expect(getTargetHandleConnectionLimit(node, 'variable-hero_image', [])).toBe(
      API_RENDER_MEDIA_LIST_MAX,
    );
    expect(
      isValidConnection(
        {
          source: 'image-1',
          sourceHandle: 'image',
          target: 'render-1',
          targetHandle: 'variable-hero_image',
        },
        [],
        [node, { id: 'image-1', type: 'image', data: {} }],
      ),
    ).toBe(true);
  });

  // Every media input accepts several wires. A media_list stays one ordered renderer
  // input; a scalar media slot is serialized into one render variation per wire.
  it('opens media variables to the Canvas variation cap', () => {
    const node = {
      id: 'render-1',
      type: 'apiRender',
      data: {
        variableDefinitions: [
          { key: 'gallery', kind: 'image', multiple: true },
          { key: 'hero_image', kind: 'image', multiple: false },
          { key: 'watermark_logo', kind: 'image', multiple: true, reserved: true },
        ],
      },
    };
    expect(getTargetHandleConnectionLimit(node, 'variable-gallery', [])).toBe(
      API_RENDER_MEDIA_LIST_MAX,
    );
    expect(getTargetHandleConnectionLimit(node, 'variable-hero_image', [])).toBe(
      API_RENDER_MEDIA_LIST_MAX,
    );
    // Reserved stays caller-forbidden: no handle, and no limit to argue about.
    expect(getAllowedTargetHandles(node)).toEqual(['variable-gallery', 'variable-hero_image']);
    expect(getTargetHandleConnectionLimit(node, 'variable-watermark_logo', [])).toBeUndefined();
  });

  it('accepts the fifth image into a multiple variable and refuses the twenty-first', () => {
    const node = {
      id: 'render-1',
      type: 'apiRender',
      data: { variableDefinitions: [{ key: 'gallery', kind: 'image', multiple: true }] },
    };
    const wire = (index: number) => ({
      id: `edge-${index}`,
      source: `image-${index}`,
      sourceHandle: 'image',
      target: 'render-1',
      targetHandle: 'variable-gallery',
    });
    const sources = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `image-${index}`,
        type: 'image',
        data: {},
      }));

    const fourWired = Array.from({ length: 4 }, (_, index) => wire(index));
    expect(isValidConnection({ ...wire(4), id: undefined }, fourWired, [node, ...sources(5)])).toBe(
      true,
    );

    const fullyWired = Array.from({ length: API_RENDER_MEDIA_LIST_MAX }, (_, index) => wire(index));
    expect(
      isValidConnection({ ...wire(API_RENDER_MEDIA_LIST_MAX), id: undefined }, fullyWired, [
        node,
        ...sources(API_RENDER_MEDIA_LIST_MAX + 1),
      ]),
    ).toBe(false);
  });

  it('caps the wire contract’s pin array at the same number the canvas enforces', () => {
    const pin = (index: number) => ({
      assetId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      versionId: `00000000-0000-4000-9000-${String(index).padStart(12, '0')}`,
    });
    const request = (count: number) => ({
      brandId: '00000000-0000-4000-8000-000000000001',
      templateKey: 'agencia-hero',
      contractHash: 'contract-1',
      variables: { gallery: Array.from({ length: count }, (_, index) => pin(index)) },
    });
    expect(
      apiRenderPreflightRequestSchema.safeParse(request(API_RENDER_MEDIA_LIST_MAX)).success,
    ).toBe(true);
    expect(
      apiRenderPreflightRequestSchema.safeParse(request(API_RENDER_MEDIA_LIST_MAX + 1)).success,
    ).toBe(false);
  });
});

describe('output settings', () => {
  it('accepts the pinned bounds and refuses everything past them', () => {
    const ok = [
      { fps: 'comp' },
      { fps: '30000/1001' },
      { fps: 25 },
      { fps: 120 },
      { audio: { enabled: false, codec: 'pcm_s24le', sampleRate: 48000, channels: 8 } },
      { audio: { bitrate: '32k' } },
      { audio: { bitrate: '512k' } },
      { video: { crf: 10, pixFmt: 'yuv422p10le', proresProfile: '4444xq' } },
    ];
    for (const value of ok) expect(encodeSettingsSchema.safeParse(value).success).toBe(true);
    const bad = [
      { fps: 0 },
      { fps: 121 },
      { fps: '121/1' },
      { fps: '30/0' },
      { fps: 'thirty' },
      { audio: { bitrate: '31k' } },
      { audio: { bitrate: '513k' } },
      { audio: { bitrate: '128' } },
      { audio: { sampleRate: 22050 } },
      { audio: { channels: 0 } },
      { audio: { channels: 1.5 } },
      { audio: { codec: 'mp3' } },
      { video: { crf: 41 } },
      { video: { pixFmt: 'rgb24' } },
      { video: { proresProfile: 'raw' } },
      { video: { bogus: 1 } },
      { gop: 12 },
    ];
    for (const value of bad) expect(encodeSettingsSchema.safeParse(value).success).toBe(false);
  });

  it('merges per leaf inside audio and video, later layers winning', () => {
    expect(
      mergeEncodeSettings({ fps: 25, audio: { sampleRate: 44100, bitrate: '128k' } }, undefined, {
        audio: { sampleRate: 48000 },
        video: { crf: 18 },
      }),
    ).toEqual({ fps: 25, audio: { sampleRate: 48000, bitrate: '128k' }, video: { crf: 18 } });
    expect(mergeEncodeSettings({}, undefined)).toBeUndefined();
    expect(compactEncodeBlock({ default: {}, outputs: { square: {} } })).toBeUndefined();
  });

  it('publishes optional template settings without breaking an older contract', () => {
    const base = {
      template: {
        key: '133',
        name: 'Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Continuum_app',
        contractVersion: 'v1',
        contractHash: 'hash',
        contractSource: 'template_forge',
        outputKinds: ['video'],
        variableCount: 0,
        previewUrl: null,
        updatedAt: null,
      },
      variables: [],
      outputs: [{ id: 'square', label: 'Square', ratio: '1:1' }],
    };
    expect(apiRenderTemplateContractSchema.parse(base).encode).toBeUndefined();
    const parsed = apiRenderTemplateContractSchema.parse({
      ...base,
      outputs: [
        {
          id: 'square',
          label: 'Square',
          ratio: '1:1',
          mediaType: 'MP4 Video (RGB)',
          frameRate: 29.97,
          encode: { fps: '30000/1001' },
        },
      ],
      encode: {
        stored: { default: { fps: 'comp' }, outputs: { square: { audio: { channels: 1 } } } },
        defaults: { mp4: { fps: '30000/1001' }, mov: { fps: 25 } },
      },
    });
    expect(parsed.outputs[0]?.frameRate).toBe(29.97);
    expect(encodeContainerOf(parsed.outputs[0]?.mediaType)).toBe('mp4');
    expect(encodeContainerOf('MOV Video (RGBA)')).toBe('mov');
    expect(encodeContainerOf('JPG image (RGB)')).toBeNull();
    expect(
      apiRenderPreflightRequestSchema.safeParse({
        brandId: '00000000-0000-4000-8000-000000000001',
        templateKey: '133',
        contractHash: 'hash',
        variables: {},
        encode: { outputs: { square: { fps: 500 } } },
      }).success,
    ).toBe(false);
  });
});

const BRAND = '00000000-0000-4000-8000-000000000001';
const DESTINATION = '00000000-0000-4000-8000-000000000009';
const createTarget = { adAccountId: 'act_1', campaignId: 'c1', adsetId: 's1' };
const replaceTarget = {
  action: 'replace',
  adAccountId: 'act_1',
  campaignId: 'c1',
  campaignName: 'Launch',
  adsetId: 's1',
  adsetName: 'Broad',
  adId: 'ad_1',
  adName: 'Hero',
  adStatus: 'ACTIVE',
  expectedCreativeId: 'cr_1',
};
const record = (extra: Record<string, unknown> = {}) => ({ variables: {}, ...extra });
const batch = (extra: Record<string, unknown>) => ({
  brandId: BRAND,
  templateKey: '133',
  contractHash: 'hash',
  ...extra,
});

describe('render-anyway overrides', () => {
  it('parse on the single and the batch preflight, next to acceptMissingFonts', () => {
    const flags = { acceptLinkedLineMismatch: true, acceptOffPaletteColor: true };
    expect(
      apiRenderBatchPreflightRequestSchema.parse(batch({ records: [record()], ...flags })),
    ).toMatchObject(flags);
    expect(
      apiRenderPreflightRequestSchema.parse({
        brandId: BRAND,
        templateKey: '133',
        contractHash: 'hash',
        variables: {},
        ...flags,
      }),
    ).toMatchObject(flags);
  });
});

describe('delivery targets', () => {
  it('pins explicit micro-only fallback behavior through batch preflight', () => {
    expect(
      apiRenderBatchPreflightRequestSchema.parse(
        batch({
          records: [record()],
          renderer: 'experimental',
          microFallbackPolicy: 'fail',
        }),
      ).microFallbackPolicy,
    ).toBe('fail');
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(
        batch({
          records: [record()],
          microFallbackPolicy: 'fail',
        }),
      ).success,
    ).toBe(false);
  });

  it('still reads a pre-union create target and fills its defaults', () => {
    expect(apiRenderDeliveryTargetSchema.parse(createTarget)).toEqual({
      ...createTarget,
      action: 'create',
      adStatus: 'PAUSED',
    });
    expect(
      apiRenderBatchPreflightRequestSchema.parse(
        batch({ delivery: createTarget, records: [record()] }),
      ).delivery,
    ).toMatchObject({ action: 'create' });
  });

  it('reads a replace target with names, and refuses a create that names an ad', () => {
    expect(apiRenderDeliveryTargetSchema.parse(replaceTarget)).toEqual(replaceTarget);
    expect(apiRenderDeliveryTargetSchema.safeParse({ ...createTarget, adId: 'ad_1' }).success).toBe(
      false,
    );
    expect(
      apiRenderDeliveryTargetSchema.safeParse({ ...createTarget, adStatus: 'ACTIVE' }).success,
    ).toBe(false);
    expect(
      apiRenderDeliveryTargetSchema.safeParse({ ...replaceTarget, adId: undefined }).success,
    ).toBe(false);
  });

  it('lets a record carry its own delivery', () => {
    const parsed = apiRenderBatchPreflightRequestSchema.parse(
      batch({
        delivery: createTarget,
        records: [record(), record({ delivery: replaceTarget, outputIds: ['square'] })],
      }),
    );
    expect(parsed.records[0]?.delivery).toBeUndefined();
    expect(parsed.records[1]?.delivery).toMatchObject({ action: 'replace', adId: 'ad_1' });
  });

  it('a replace, record-level or inherited from the batch, needs exactly one output', () => {
    const twoOutputs = apiRenderBatchPreflightRequestSchema.safeParse(
      batch({ records: [record({ delivery: replaceTarget, outputIds: ['square', 'story'] })] }),
    );
    expect(twoOutputs.success).toBe(false);
    expect(twoOutputs.error?.issues[0]?.path).toEqual(['records', 0, 'outputIds']);
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(
        batch({ records: [record({ delivery: replaceTarget })] }),
      ).success,
    ).toBe(false);
    // the batch-level replace applies to a record with no delivery of its own
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(
        batch({ delivery: replaceTarget, records: [record({ outputIds: ['square', 'story'] })] }),
      ).success,
    ).toBe(false);
    // ...but a record-level create wins over it
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(
        batch({
          delivery: replaceTarget,
          records: [record({ delivery: createTarget, outputIds: ['square', 'story'] })],
        }),
      ).success,
    ).toBe(true);
    expect(
      apiRenderPreflightRequestSchema.safeParse(
        batch({ variables: {}, delivery: replaceTarget, outputIds: ['a', 'b'] }),
      ).success,
    ).toBe(false);
  });

  it('carries the Slack destination inside the confirmed batch request', () => {
    expect(
      apiRenderBatchPreflightRequestSchema.parse(
        batch({ records: [record()], slack: { destinationId: DESTINATION } }),
      ).slack,
    ).toEqual({ destinationId: DESTINATION });
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(
        batch({ records: [record()], slack: { destinationId: 'not-a-uuid' } }),
      ).success,
    ).toBe(false);
  });
});

describe('Forge Studio seams', () => {
  const summary = {
    key: '133',
    name: '[DRAFT/agent] forge_bench_starcraft',
    bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    environment: 'Continuum_app',
    contractVersion: 'v1',
    contractHash: 'hash',
    contractSource: 'template_forge',
    outputKinds: ['image'],
    variableCount: 0,
    previewUrl: null,
    updatedAt: null,
  };

  it('template summaries default displayName to null for an older server', () => {
    expect(apiRenderTemplateSummarySchema.parse(summary).displayName).toBeNull();
    expect(
      apiRenderTemplateSummarySchema.parse({ ...summary, displayName: 'StarCraft Promo' })
        .displayName,
    ).toBe('StarCraft Promo');
  });

  it('a template the fleet could not describe keeps its marker; a described one has none', () => {
    const marked = apiRenderTemplateSummarySchema.parse({ ...summary, unavailable: true });
    expect(marked.unavailable).toBe(true);
    expect(apiRenderTemplateSummarySchema.parse(summary)).not.toHaveProperty('unavailable');
    const described = { ...summary, unavailable: false };
    expect(apiRenderTemplateSummarySchema.safeParse(described).success).toBe(false);
  });

  it('an output may carry its own layout, in the same shape as the contract layout', () => {
    const layout = {
      comp: { name: 'Story', width: 1080, height: 1920 },
      boxes: [{ key: 'headline', label: 'Headline', box: [0, 0, 100, 50] }],
    };
    const parsed = apiRenderTemplateContractSchema.parse({
      template: summary,
      variables: [],
      layout,
      outputs: [
        { id: 'story', label: 'Story', ratio: '9:16', layout },
        { id: 'square', label: 'Square', ratio: '1:1' },
      ],
    });
    expect(parsed.outputs[0]?.layout).toEqual(parsed.layout);
    expect(parsed.outputs[1]?.layout).toBeUndefined();
  });

  it('jobs expose delivery target, Slack post and approval, all null on an older server', () => {
    const job = {
      id: '00000000-0000-4000-8000-000000000010',
      brandId: BRAND,
      templateKey: '133',
      templateName: 'Hero',
      contractHash: 'hash',
      taskUid: null,
      status: 'finished',
      outputs: [],
      delivery: [],
      error: null,
      createdAt: '2026-09-14T00:00:00.000Z',
      updatedAt: '2026-09-14T00:00:00.000Z',
    };
    const old = apiRenderJobSchema.parse(job);
    expect([old.deliveryTarget, old.slackDelivery, old.approval]).toEqual([null, null, null]);

    const current = apiRenderJobSchema.parse({
      ...job,
      deliveryTarget: replaceTarget,
      slackDelivery: {
        destinationId: DESTINATION,
        channelName: 'starcraft-ops',
        status: 'posted',
        permalink: 'https://example.slack.com/archives/C1/p1',
        postedAt: '2026-09-14T00:01:00.000Z',
      },
      approval: { status: 'awaiting_approval', decidedAt: null },
    });
    expect(current.deliveryTarget).toMatchObject({ action: 'replace', adName: 'Hero' });
    expect(current.slackDelivery?.status).toBe('posted');
    expect(current.approval?.status).toBe('awaiting_approval');
    expect(
      apiRenderJobSchema.safeParse({
        ...job,
        slackDelivery: { destinationId: DESTINATION, channelName: 'x', status: 'sent' },
      }).success,
    ).toBe(false);
  });

  it('a job names the workspace binding it ran on', () => {
    const job = {
      id: '00000000-0000-4000-8000-000000000011',
      brandId: BRAND,
      bindingId: '00000000-0000-4000-8000-000000000012',
      templateKey: '133',
      templateName: 'Hero',
      contractHash: 'hash',
      taskUid: null,
      status: 'finished',
      outputs: [],
      delivery: [],
      error: null,
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    };
    expect(apiRenderJobSchema.parse(job).bindingId).toBe(job.bindingId);
  });

  it('the jobs list filters by template', () => {
    expect(apiRenderJobListQuerySchema.parse({ brandId: BRAND, templateKey: '133' })).toEqual({
      brandId: BRAND,
      limit: 20,
      templateKey: '133',
    });
    expect(apiRenderJobListQuerySchema.parse({ brandId: BRAND, limit: '5' }).limit).toBe(5);
  });

  it('delivery destinations: list, Slack channels, and create', () => {
    const destinations = apiRenderDeliveryDestinationsResponseSchema.parse({
      slack: {
        state: 'ready',
        workspaceName: 'Continuum',
        destinations: [
          { id: DESTINATION, role: 'ops', channelId: 'C1', channelName: 'starcraft-ops' },
        ],
      },
      meta: { connected: false, adAccountId: null, adAccountName: null },
    });
    expect(destinations.slack.destinations[0]?.role).toBe('ops');
    expect(
      apiRenderDeliveryDestinationsResponseSchema.safeParse({
        ...destinations,
        slack: { ...destinations.slack, state: 'connected' },
      }).success,
    ).toBe(false);

    expect(
      apiRenderSlackChannelListResponseSchema.parse({
        workspaceName: null,
        channels: [{ id: 'C1', name: 'general', isPrivate: false, isMember: true }],
      }).channels,
    ).toHaveLength(1);

    for (const role of ['ops', 'client', 'alerts'] as const) {
      expect(
        apiRenderCreateDeliveryDestinationRequestSchema.safeParse({
          brandId: BRAND,
          role,
          channelId: 'C1',
        }).success,
      ).toBe(true);
    }
    // `dm` is addressed by `connection_id`, not a channel: the `chat_destinations_addressed`
    // CHECK refuses the row and `postToDestination` refuses a non-channel destination outright,
    // so a dm a Settings hub could "add" could never be posted to. Refused at the contract.
    expect(
      apiRenderCreateDeliveryDestinationRequestSchema.safeParse({
        brandId: BRAND,
        role: 'dm',
        channelId: 'C1',
      }).success,
    ).toBe(false);
  });

  it('a room carries who can decide in it, and the retire path addresses it by id', () => {
    const withCounts = apiRenderDeliveryDestinationsResponseSchema.parse({
      slack: {
        state: 'ready',
        workspaceName: 'Continuum',
        destinations: [
          {
            id: DESTINATION,
            role: 'client',
            channelId: 'C1',
            channelName: 'starcraft-client',
            workspaceName: 'Continuum',
            activeApprovers: 2,
            requestedApprovers: 1,
          },
        ],
      },
      meta: { connected: false, adAccountId: null, adAccountName: null },
    });
    expect(withCounts.slack.destinations[0]).toMatchObject({
      activeApprovers: 2,
      requestedApprovers: 1,
    });
    // Optional, because the schema is strict and the Frontend ships before the Backend fills them:
    // a room from a Backend too old to count them parses, and reads as "unknown", never as zero.
    const withoutCounts = apiRenderDeliveryDestinationsResponseSchema.parse({
      ...withCounts,
      slack: {
        ...withCounts.slack,
        destinations: [
          { id: DESTINATION, role: 'client', channelId: 'C1', channelName: 'starcraft-client' },
        ],
      },
    });
    expect(withoutCounts.slack.destinations[0]?.activeApprovers).toBeUndefined();
    // A count is a whole number of people.
    for (const activeApprovers of [-1, 1.5]) {
      expect(
        apiRenderDeliveryDestinationsResponseSchema.safeParse({
          ...withCounts,
          slack: {
            ...withCounts.slack,
            destinations: [{ ...withCounts.slack.destinations[0], activeApprovers }],
          },
        }).success,
      ).toBe(false);
    }

    expect(apiRenderDestinationRoute(DESTINATION)).toBe(
      `${API_RENDER_DESTINATIONS_ROUTE}/${DESTINATION}`,
    );
  });
});

describe('delivery target account name', () => {
  it('both arms carry an optional adAccountName', () => {
    const base = { adAccountId: 'act_1', campaignId: 'c', adsetId: 's' };
    expect(
      apiRenderDeliveryTargetSchema.parse({ ...base, adAccountName: 'StarCraft Ads' }),
    ).toMatchObject({ adAccountName: 'StarCraft Ads' });
    expect(
      apiRenderDeliveryTargetSchema.parse({
        ...base,
        action: 'replace',
        adId: 'a',
        adAccountName: 'StarCraft Ads',
      }),
    ).toMatchObject({ adAccountName: 'StarCraft Ads' });
    expect(apiRenderDeliveryTargetSchema.parse(base)).not.toHaveProperty('adAccountName');
  });
});

describe('approval destinations and the package summary', () => {
  const DESTINATION = '00000000-0000-4000-8000-0000000000d1';
  const PACKAGE = '00000000-0000-4000-8000-0000000000a1';
  const summary = {
    packageId: PACKAGE,
    destinations: [
      { id: DESTINATION, platform: 'whatsapp', name: 'Agencia approvals', activeApprovers: 0 },
    ],
    warning: 'Nobody can approve yet.',
  };

  it('both preflight requests take approval destinations, and refuse a non-uuid', () => {
    expect(
      apiRenderBatchPreflightRequestSchema.parse(
        batch({
          delivery: createTarget,
          records: [record()],
          approvalDestinationIds: [DESTINATION],
        }),
      ).approvalDestinationIds,
    ).toEqual([DESTINATION]);
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(
        batch({ records: [record()], approvalDestinationIds: ['#renders'] }),
      ).success,
    ).toBe(false);
    expect(
      apiRenderPreflightRequestSchema.parse({
        brandId: BRAND,
        templateKey: '133',
        contractHash: 'hash',
        variables: {},
        approvalDestinationIds: [DESTINATION],
      }).approvalDestinationIds,
    ).toEqual([DESTINATION]);
  });

  it('a summary names each destination with its active approvers; an older server reads as none', () => {
    expect(apiRenderApprovalSummarySchema.parse(summary)).toEqual(summary);
    expect(
      apiRenderApprovalSummarySchema.safeParse({
        ...summary,
        destinations: [{ ...summary.destinations[0], platform: 'teams' }],
      }).success,
    ).toBe(false);
    const response = {
      batchId: PACKAGE,
      confirmationToken: 't',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-09-15T00:00:00.000Z',
      template: {
        key: '133',
        name: 'Hero',
        bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        environment: 'Parsed_app',
        contractVersion: '1',
        contractHash: 'hash',
        contractSource: 'template_forge',
        outputKinds: ['image'],
        variableCount: 0,
        previewUrl: null,
        updatedAt: null,
      },
      target: null,
      records: [],
      effects: 'none',
    };
    expect(apiRenderBatchPreflightResponseSchema.parse(response).approval).toBeNull();
    expect(
      apiRenderBatchPreflightResponseSchema.parse({ ...response, approval: summary }).approval,
    ).toEqual(summary);
  });
});

describe('clipRequirement', () => {
  it('states the clip length as a demand, not as a duration', () => {
    const shown = clipRequirement({ fromSec: 0, toSec: 10, playsSec: 6.25 });
    // The bare "10.0s" this replaces read as the clip's own length; it is the minimum.
    expect(shown?.chip).toBe('\u226510.0s');
    expect(shown?.detail).toBe(
      'Plays 0.0s\u201310.0s of the clip, on screen up to 6.3s. ' +
        'A shorter clip runs out and leaves the layer empty.',
    );
  });

  it('fits the column it is shown in', () => {
    expect(clipRequirement({ fromSec: 0, toSec: 123.4, playsSec: 9 })?.chip.length).toBeLessThan(9);
  });

  it('is null when there is no clip, so a text slot shows its budget instead', () => {
    expect(clipRequirement(null)).toBeNull();
    expect(clipRequirement(undefined)).toBeNull();
  });
});

describe('linked fields take their value from their source', () => {
  const field = (key: string, derivedFrom: { key: string; line: number | null } | null = null) => ({
    key,
    label: key,
    derivedFrom,
  });
  const headline = field('headline');
  const outline = field('outline', { key: 'headline', line: null });
  const front = field('front', { key: 'headline', line: 2 });

  it('copies the whole value into every repeated copy', () => {
    expect(expandLinkedValues([headline, outline], { headline: 'TRAIN HARD' })).toEqual({
      values: { headline: 'TRAIN HARD', outline: 'TRAIN HARD' },
      problems: [],
    });
  });

  it('splits authored lines across layers, and a copy shows what its source now shows', () => {
    const { values, problems } = expandLinkedValues([headline, front, outline], {
      headline: 'TRAIN HARD\r\nFEEL STRONG\n',
    });
    expect(problems).toEqual([]);
    expect(values).toEqual({ headline: 'TRAIN HARD', front: 'FEEL STRONG', outline: 'TRAIN HARD' });
  });

  it('refuses a split that does not fit, naming the fields, and never guesses one', () => {
    for (const text of ['TRAIN HARD', 'TRAIN\nHARD\nFEEL STRONG']) {
      const { values, problems } = expandLinkedValues([headline, front], { headline: text });
      expect(problems).toHaveLength(1);
      expect(problems[0]?.key).toBe('headline');
      expect(problems[0]?.message).toContain('headline needs 2 lines');
      expect(problems[0]?.message).toContain('front');
      expect(values).toEqual({ headline: text });
    }
  });

  it('refuses links that cannot resolve', () => {
    const chained = field('chained', { key: 'outline', line: null });
    const self = field('self', { key: 'self', line: null });
    const gap = field('gap', { key: 'headline', line: 3 });
    expect(expandLinkedValues([headline, outline, chained], {}).problems).toHaveLength(1);
    expect(expandLinkedValues([self], {}).problems).toHaveLength(1);
    expect(expandLinkedValues([headline, gap], { headline: 'A\nB' }).problems).toEqual([
      {
        key: 'headline',
        message: "headline's linked lines must run 2, 3, … with none repeated or skipped.",
      },
    ]);
  });

  it('leaves an unset source alone: the fields keep what the file says', () => {
    expect(expandLinkedValues([headline, outline, front], {}).values).toEqual({});
  });

  it('marks only the line-count problem as one a person may render through', () => {
    const [problem] = expandLinkedValues([headline, front], { headline: 'ONE LINE' }).problems;
    expect(problem?.overridable).toBe(true);
    const gap = field('gap', { key: 'headline', line: 3 });
    expect(
      expandLinkedValues([headline, gap], { headline: 'A\nB' }).problems[0]?.overridable,
    ).toBeUndefined();
  });

  it('with the override, joins extra lines onto the last layer and leaves missing ones empty', () => {
    const lenient = { lenientLineCount: true };
    const back = field('back', { key: 'headline', line: 3 });
    expect(
      expandLinkedValues([headline, front], { headline: 'TRAIN\nHARD\nFEEL STRONG' }, lenient),
    ).toEqual({ values: { headline: 'TRAIN', front: 'HARD FEEL STRONG' }, problems: [] });
    expect(expandLinkedValues([headline, front, back], { headline: 'TRAIN' }, lenient)).toEqual({
      values: { headline: 'TRAIN', front: '', back: '' },
      problems: [],
    });
    // A template that links wrongly is still refused: the override is about the text, not the file.
    const gap = field('gap', { key: 'headline', line: 3 });
    expect(expandLinkedValues([headline, gap], { headline: 'A' }, lenient).problems).toHaveLength(
      1,
    );
  });
});

describe('what a render fills each field with', () => {
  const variable = (key: string, over: Record<string, unknown> = {}) => ({
    key,
    label: key,
    derivedFrom: null,
    defaultValue: null,
    exposed: true,
    fallback: null,
    ...over,
  });

  it('the row wins; an empty field takes the saved default; a switched-off one what the file says', () => {
    const variables = [
      variable('headline', { defaultValue: 'TRAIN HARD' }),
      variable('logo', { defaultValue: { assetId: '11111111-1111-4111-8111-111111111111' } }),
      variable('legal', { exposed: false, fallback: 'Aplican restricciones' }),
      variable('cta'),
    ];
    expect(effectiveRenderValues(variables, { headline: 'GO' }).values).toEqual({
      headline: 'GO',
      logo: { assetId: '11111111-1111-4111-8111-111111111111' },
    });
    expect(effectiveRenderValues(variables, {}, { fallback: true }).values).toEqual({
      headline: 'TRAIN HARD',
      logo: { assetId: '11111111-1111-4111-8111-111111111111' },
      legal: 'Aplican restricciones',
    });
  });

  it('a default feeds the fields linked to it', () => {
    const variables = [
      variable('headline', { defaultValue: 'TRAIN HARD\nFEEL STRONG' }),
      variable('front', { exposed: false, derivedFrom: { key: 'headline', line: 2 } }),
    ];
    expect(effectiveRenderValues(variables, {}).values).toEqual({
      headline: 'TRAIN HARD',
      front: 'FEEL STRONG',
    });
  });
});

// A newer Backend may add keys, codes and severities before this client ships. Responses drop
// what they do not know instead of failing the screen; requests still refuse it, because a
// rolled-back Backend must 400 a field it cannot honour rather than silently ignore it.
describe('responses read a newer server; requests stay strict', () => {
  const summary = {
    key: '133',
    name: 'Hero',
    bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    environment: 'Parsed_app',
    contractVersion: '1',
    contractHash: 'hash',
    contractSource: 'template_forge' as const,
    outputKinds: ['image' as const],
    variableCount: 1,
    previewUrl: null,
    updatedAt: null,
  };

  it('strips an unknown key from a job and from what it nests', () => {
    const parsed = apiRenderJobSchema.parse({
      id: '00000000-0000-4000-8000-000000000010',
      brandId: BRAND,
      templateKey: '133',
      templateName: 'Hero',
      contractHash: 'hash',
      taskUid: null,
      status: 'finished',
      outputs: [
        {
          id: 'o1',
          kind: 'image',
          fileName: 'hero.jpg',
          mimeType: 'image/jpeg',
          url: 'https://example.com/hero.jpg',
          width: 1080,
          height: 1080,
          rowIndex: 3,
        },
      ],
      delivery: [],
      error: null,
      createdAt: '2026-09-14T00:00:00.000Z',
      updatedAt: '2026-09-14T00:00:00.000Z',
      warnings: [{ code: 'NEW_WARNING', message: 'Something new', source: 'v2' }],
      fit: {
        slots: [{ key: 'logo', state: 'unknown', unknownReason: 'new_reason', why: 'x' }],
        escalate: true,
        why: 'x',
      },
      judge: {
        state: 'fail',
        verdict: {
          overall: 'fail',
          confidence: 0.9,
          findings: [{ kind: 'new_kind', layerHint: 'Logo', severity: 'high' }],
        },
      },
      somethingNew: true,
    });
    expect(parsed).not.toHaveProperty('somethingNew');
    expect(parsed.outputs[0]).not.toHaveProperty('rowIndex');
    expect(parsed.warnings).toEqual([{ code: 'NEW_WARNING', message: 'Something new' }]);
    expect(parsed.fit?.slots[0]?.unknownReason).toBeNull();
    expect(parsed.judge?.verdict?.findings[0]?.kind).toBe('new_kind');
  });

  it('reads an unknown guardrail code, and an unknown severity as not checked', () => {
    const parsed = apiRenderPreflightResponseSchema.parse({
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template: { ...summary, somethingNew: 1 },
      target: null,
      inputKeys: [],
      effects: 'none',
      guardrails: [{ code: 'NEW_CODE', severity: 'advisory', message: 'New check' }],
    });
    expect(parsed.guardrails).toEqual([
      { code: 'NEW_CODE', severity: 'unknown', message: 'New check' },
    ]);
    expect(parsed.template).not.toHaveProperty('somethingNew');
  });

  it('reads an unknown readiness severity as not checked', () => {
    const parsed = apiRenderBatchPreflightResponseSchema.parse({
      batchId: '00000000-0000-4000-8000-000000000011',
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template: summary,
      target: null,
      records: [{ label: 'Row 1', inputKeys: [], somethingNew: 0 }],
      readiness: {
        state: 'READY',
        totalRows: 1,
        readyRows: 1,
        blockedRows: 0,
        unknownRows: 0,
        findings: [{ code: 'NEW', severity: 'info', message: 'm', rowIndexes: [0] }],
      },
      effects: 'none',
    });
    expect(parsed.readiness.findings[0]?.severity).toBe('unknown');
    expect(parsed.records[0]).not.toHaveProperty('somethingNew');
  });

  describe('a render-advisories-v2 batch preflight', () => {
    const v1 = {
      batchId: '00000000-0000-4000-8000-000000000011',
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template: summary,
      target: null,
      records: [
        { label: 'Row 1', inputKeys: ['headline'], engine: 'fleet' },
        { label: 'Row 2', inputKeys: ['headline'], engine: 'fleet' },
      ],
      readiness: {
        state: 'READY',
        totalRows: 2,
        readyRows: 2,
        blockedRows: 0,
        unknownRows: 0,
        findings: [],
      },
      effects: 'none',
      approval: null,
    };
    const block = {
      code: 'BRAND_COLOR_OUTSIDE_PALETTE',
      severity: 'block',
      message: 'Off palette',
      variableKey: 'bg',
    };
    const v2 = {
      ...v1,
      records: [
        { ...v1.records[0], rowIndex: 0, status: 'ready' },
        { ...v1.records[1], rowIndex: 1, status: 'blocked', blocks: [block] },
        { label: 'Row 3', inputKeys: [], engine: 'fleet', rowIndex: 2, status: 'not_checked' },
      ],
      readiness: {
        state: 'BLOCKED',
        totalRows: 3,
        readyRows: 1,
        blockedRows: 1,
        unknownRows: 1,
        findings: [
          { ...block, rowIndexes: [1] },
          { code: 'ROW_NOT_CHECKED', severity: 'unknown', message: 'Not checked', rowIndexes: [2] },
        ],
      },
    };

    it('reads each record by its row, status and blocks', () => {
      const parsed = apiRenderBatchPreflightResponseSchema.parse(v2);
      expect(parsed.records.map(({ rowIndex, status }) => [rowIndex, status])).toEqual([
        [0, 'ready'],
        [1, 'blocked'],
        [2, 'not_checked'],
      ]);
      expect(parsed.records[1]?.blocks).toEqual([block]);
      expect(parsed.records[0]).not.toHaveProperty('blocks');
      expect(parsed.readiness).toEqual(v2.readiness);
    });

    it('reads a v1 body exactly as before: no v2 field appears', () => {
      const parsed = apiRenderBatchPreflightResponseSchema.parse(v1);
      expect(parsed.records).toEqual(v1.records);
      expect(parsed.readiness).toEqual(v1.readiness);
      for (const record of parsed.records) {
        expect(Object.keys(record).sort()).toEqual(['engine', 'inputKeys', 'label']);
      }
    });

    it('still reads a v2 body with a key or status this build does not know', () => {
      const parsed = apiRenderBatchPreflightResponseSchema.parse({
        ...v2,
        records: [
          { ...v2.records[0], somethingNew: true },
          { ...v2.records[1], status: 'deferred' },
          v2.records[2],
        ],
        somethingNew: { nested: 1 },
      });
      expect(parsed).not.toHaveProperty('somethingNew');
      expect(parsed.records[0]).not.toHaveProperty('somethingNew');
      expect(parsed.records[1]?.status).toBe('not_checked');
    });
  });

  it('still refuses an unknown key on both preflight requests', () => {
    const single = {
      brandId: BRAND,
      templateKey: '133',
      contractHash: 'hash',
      variables: {},
    };
    expect(apiRenderPreflightRequestSchema.safeParse(single).success).toBe(true);
    expect(apiRenderPreflightRequestSchema.safeParse({ ...single, lenient: true }).success).toBe(
      false,
    );
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(batch({ records: [record()] })).success,
    ).toBe(true);
    expect(
      apiRenderBatchPreflightRequestSchema.safeParse(batch({ records: [record({ rowIndex: 0 })] }))
        .success,
    ).toBe(false);
  });
});

// Values a caller reads and later sends back keep what this build cannot name, so a save never
// drops a newer server's key. The requests that send them back still refuse it.
describe('round-tripped values keep unknown keys on read; requests still refuse them', () => {
  const ASSET = '00000000-0000-4000-8000-000000000004';
  const ROW = '00000000-0000-4000-8000-000000000020';
  const pin = { assetId: ASSET, crop: 'square' };
  const delivery = { ...replaceTarget, placement: 'reels' };
  const encode = { default: { fps: 25, tone: 'hdr', audio: { channels: 2, loudness: -14 } } };
  const template = {
    key: '133',
    name: 'Hero',
    bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    environment: 'Parsed_app',
    contractVersion: '1',
    contractHash: 'hash',
    contractSource: 'template_forge' as const,
    outputKinds: ['video' as const],
    variableCount: 1,
    previewUrl: null,
    updatedAt: null,
  };
  const row = {
    id: ROW,
    parentId: null,
    label: 'Hero',
    overrides: { image: pin, gallery: [pin] },
    evidence: { headline: { kind: 'media', assetId: ASSET, score: 0.9 } },
    encode,
    clearedEncodeKeys: { default: ['fps'], scope: 'all' },
    delivery,
    pinnedBy: 'agent',
  };

  it('a preflight keeps them on watermarkLogo and renderInput', () => {
    const parsed = apiRenderPreflightResponseSchema.parse({
      confirmationToken: 'token',
      confirmationHash: 'a'.repeat(64),
      expiresAt: '2026-08-24T10:00:00.000Z',
      template,
      target: null,
      inputKeys: ['watermark_logo'],
      effects: 'none',
      watermarkLogo: pin,
      renderInput: { image: pin },
    });
    expect(parsed.watermarkLogo).toEqual(pin);
    expect(parsed.renderInput).toEqual({ image: pin });
  });

  it('a job keeps them on renderInput and deliveryTarget', () => {
    const parsed = apiRenderJobSchema.parse({
      id: '00000000-0000-4000-8000-000000000010',
      brandId: BRAND,
      templateKey: '133',
      templateName: 'Hero',
      contractHash: 'hash',
      taskUid: null,
      status: 'finished',
      outputs: [],
      delivery: [],
      error: null,
      createdAt: '2026-09-14T00:00:00.000Z',
      updatedAt: '2026-09-14T00:00:00.000Z',
      renderInput: { gallery: [pin] },
      deliveryTarget: delivery,
    });
    expect(parsed.renderInput).toEqual({ gallery: [pin] });
    expect(parsed.deliveryTarget).toEqual(delivery);
  });

  it('a template contract keeps them on every encode block', () => {
    const parsed = apiRenderTemplateContractSchema.parse({
      template,
      variables: [],
      outputs: [{ id: 'square', label: 'Square', ratio: '1:1', encode: encode.default }],
      encode: { stored: encode, defaults: { mp4: encode.default, mov: { fps: 25 } } },
    });
    expect(parsed.outputs[0]?.encode).toEqual(encode.default);
    expect(parsed.encode?.stored).toEqual(encode);
    expect(parsed.encode?.defaults.mp4).toEqual(encode.default);
  });

  it('a render set keeps them on its rows, its settings and everything a row carries', () => {
    const newerTarget = { ...createTarget, placement: 'reels' };
    const parsed = forgeRenderSetSchema.parse({
      id: '00000000-0000-4000-8000-000000000021',
      brandId: BRAND,
      bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
      name: 'Set',
      templateKey: '133',
      contractHash: 'hash',
      revision: 1,
      rows: [row],
      settings: { metaTarget: newerTarget, final: true, somethingNew: 1 },
      createdAt: '2026-09-14T00:00:00.000Z',
      updatedAt: '2026-09-14T00:00:00.000Z',
    });
    expect(parsed.rows[0]).toMatchObject(row);
    expect(parsed.settings).toMatchObject({ metaTarget: newerTarget, somethingNew: 1 });
    expect(forgeRenderSetSettingsSchema.safeParse({ metaTarget: newerTarget }).success).toBe(false);
    expect(forgeRenderSetSettingsSchema.safeParse({ somethingNew: 1 }).success).toBe(false);
  });

  it('the requests that send them back refuse each one', () => {
    const preflight = { brandId: BRAND, templateKey: '133', contractHash: 'hash', variables: {} };
    expect(apiRenderPreflightRequestSchema.safeParse(preflight).success).toBe(true);
    // A create target, so the only thing wrong with it is the extra key: a replace without
    // exactly one outputId is refused for that reason alone.
    expect(
      apiRenderPreflightRequestSchema.safeParse({ ...preflight, delivery: createTarget }).success,
    ).toBe(true);
    const createDelivery = { ...createTarget, placement: 'reels' };
    for (const extra of [{ variables: { image: pin } }, { delivery: createDelivery }, { encode }]) {
      expect(apiRenderPreflightRequestSchema.safeParse({ ...preflight, ...extra }).success).toBe(
        false,
      );
    }
    const set = {
      brandId: BRAND,
      bindingId: '5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
      name: 'Set',
      templateKey: '133',
      contractHash: 'hash',
    };
    const plainRow = { id: ROW, parentId: null, label: 'Hero' };
    expect(createForgeRenderSetRequestSchema.safeParse({ ...set, rows: [plainRow] }).success).toBe(
      true,
    );
    for (const key of Object.keys(row).filter((k) => !(k in plainRow))) {
      const bad = { ...plainRow, [key]: row[key as keyof typeof row] };
      expect(createForgeRenderSetRequestSchema.safeParse({ ...set, rows: [bad] }).success).toBe(
        false,
      );
    }
  });
});
