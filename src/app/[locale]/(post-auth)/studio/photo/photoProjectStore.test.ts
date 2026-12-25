import { beforeEach, describe, expect, it } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ASSET,
  BRAND,
  PATH,
  PROJECT,
  photoProject,
  photoRow,
  photoSource,
  VERSION,
} from '@/components/photo-studio/photoTestSupport.testing';
import {
  createPhotoProject,
  loadPhotoProject,
  resolvePhotoProject,
  savePhotoProject,
} from './photoProjectStore';

type Row = Record<string, unknown>;

const contains = (held: unknown, wanted: unknown): boolean =>
  wanted && typeof wanted === 'object'
    ? Object.entries(wanted).every(([key, value]) => contains((held as Row | null)?.[key], value))
    : held === wanted;

/** The tables the store reads, and the Edge Function's create and compare-and-swap update. */
class FakeSupabase {
  tables: Record<string, Row[]> = { canvas_workflows: [], assets: [], asset_versions: [] };
  writes: Row[] = [];
  /** Runs before the function touches the row: a rival writer, or a failure after the commit. */
  beforeWrite: (() => void) | null = null;
  loseReply = false;
  private clock = 1;

  schema = () => ({ from: (table: string) => this.query(this.tables[table]) });

  private query(rows: Row[]) {
    let found = [...rows];
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => narrow((row) => row[column] === value),
      is: (column: string, value: unknown) => narrow((row) => (row[column] ?? null) === value),
      in: (column: string, values: unknown[]) => narrow((row) => values.includes(row[column])),
      contains: (column: string, value: unknown) => narrow((row) => contains(row[column], value)),
      order: (column: string) => {
        found.sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1));
        return chain;
      },
      limit: () => chain,
      maybeSingle: async () => ({ data: structuredClone(found[0] ?? null), error: null }),
      // biome-ignore lint/suspicious/noThenProperty: PostgREST builders are thenables.
      then: (resolve: (value: unknown) => unknown) => resolve({ data: found, error: null }),
    };
    const narrow = (keep: (row: Row) => boolean) => {
      found = found.filter(keep);
      return chain;
    };
    return chain;
  }

  functions = {
    invoke: async (_name: string, { body }: { body: Row }) => {
      this.beforeWrite?.();
      this.beforeWrite = null;
      this.writes.push(body);
      const stamp = `2026-12-02T00:00:00.00000${this.clock++}+00:00`;
      const rows = this.tables.canvas_workflows;
      if (body.action === 'create') {
        const row = photoRow({
          id: crypto.randomUUID(),
          name: body.name,
          nodes: body.nodes,
          metadata: body.metadata,
          created_at: stamp,
          updated_at: stamp,
        });
        rows.push(row);
        return { data: { workflow: row }, error: null };
      }
      const row = rows.find(
        (entry) => entry.id === body.workflowId && entry.updated_at === body.expectedUpdatedAt,
      );
      if (!row) return { data: null, error: { context: new Response(null, { status: 409 }) } };
      Object.assign(
        row,
        JSON.parse(JSON.stringify({ nodes: body.nodes, metadata: body.metadata })),
      );
      row.updated_at = stamp;
      return this.loseReply
        ? { data: null, error: { context: new Response(null, { status: 409 }) } }
        : { data: { workflow: structuredClone(row) }, error: null };
    },
  };
}

let db: FakeSupabase;
const context = () => ({ client: db as unknown as SupabaseClient, accessToken: 'token' });
const createInput = { ...photoSource, brandId: BRAND };

beforeEach(() => {
  db = new FakeSupabase();
  db.tables.assets.push({ id: ASSET, brand_id: BRAND, title: 'Hero shot', file_name: 'hero.png' });
  db.tables.asset_versions.push({
    id: VERSION,
    asset_id: ASSET,
    brand_id: BRAND,
    bucket: 'media-library',
    storage_path: PATH,
    version_number: 1,
  });
});

describe('createPhotoProject', () => {
  it('stores one pinned layerEditor node and reopens the same project next time', async () => {
    const created = await createPhotoProject(context(), createInput);
    if (!created.ok) throw new Error(created.code);
    const [row] = db.tables.canvas_workflows;
    expect(row.name).toBe('Hero shot');
    expect(row.nodes).toHaveLength(1);
    expect(await createPhotoProject(context(), createInput)).toEqual(created);
    expect(db.tables.canvas_workflows).toHaveLength(1);
  });

  it('stores nothing when the version is not the one behind the file', async () => {
    const result = await createPhotoProject(context(), { ...createInput, versionId: PROJECT });
    expect(result).toEqual({ ok: false, code: 'missing_source', layerNames: ['hero.png'] });
    expect(db.writes).toEqual([]);
  });

  it('opens the project someone else created at the same moment', async () => {
    db.beforeWrite = () => db.tables.canvas_workflows.push(photoRow());
    expect(await createPhotoProject(context(), createInput)).toEqual({ ok: true, value: PROJECT });
  });
});

describe('savePhotoProject', () => {
  const save = (change: Partial<Parameters<typeof savePhotoProject>[1]>) =>
    savePhotoProject(context(), {
      brandId: BRAND,
      projectId: PROJECT,
      expectedUpdatedAt: photoProject().updatedAt,
      ...change,
    });
  const moved = () => {
    const { document } = photoProject();
    return {
      ...document,
      layers: document.layers.map((layer) => ({ ...layer, position: { x: 7, y: 9 } })),
    };
  };

  beforeEach(() => {
    db.tables.canvas_workflows.push(photoRow());
  });

  it('stores the edit so that a reopen returns it', async () => {
    const saved = await save({ document: moved() });
    expect(saved.ok).toBe(true);
    const reopened = await loadPhotoProject(context(), { brandId: BRAND, projectId: PROJECT });
    if (!reopened.ok) throw new Error(reopened.code);
    expect(reopened.value.document).toEqual(moved());
    expect(reopened.value.updatedAt).not.toBe(photoProject().updatedAt);
  });

  it('pins a layer that arrived without its version', async () => {
    const document = moved();
    document.layers[0].sourceVersionId = undefined;
    const saved = await save({ document });
    if (!saved.ok) throw new Error(saved.code);
    expect(saved.value.document.layers[0].sourceVersionId).toBe(VERSION);
  });

  it('writes nothing when a layer has no stored source', async () => {
    const document = moved();
    document.layers.push({
      ...document.layers[0],
      id: 'loose',
      name: 'Logo',
      sourceAssetId: undefined,
    });
    expect(await save({ document })).toEqual({
      ok: false,
      code: 'missing_source',
      layerNames: ['Logo'],
    });
    expect(db.writes).toEqual([]);
  });

  it('refuses a save made from a stale copy', async () => {
    expect((await save({ document: moved() })).ok).toBe(true);
    const { document } = photoProject();
    expect(await save({ document: { ...document, background: '#ffffff' } })).toEqual({
      ok: false,
      code: 'conflict',
    });
  });

  it('refuses when a rival save lands between the read and the write', async () => {
    db.beforeWrite = () => {
      db.tables.canvas_workflows[0].updated_at = '2026-12-01T09:00:00+00:00';
    };
    expect(await save({ document: moved() })).toEqual({ ok: false, code: 'conflict' });
  });

  it('accepts its own save when only the reply was lost', async () => {
    db.loseReply = true;
    const saved = await save({ document: moved() });
    if (!saved.ok) throw new Error(saved.code);
    expect(saved.value.document).toEqual(moved());
  });
});

describe('resolvePhotoProject', () => {
  it('reopens the project from the asset it exported', async () => {
    const outputAssetId = '44444444-4444-4444-8444-444444444444';
    db.tables.canvas_workflows.push(photoRow());
    const saved = await savePhotoProject(context(), {
      brandId: BRAND,
      projectId: PROJECT,
      expectedUpdatedAt: photoProject().updatedAt,
      output: {
        assetId: outputAssetId,
        versionId: '55555555-5555-4555-8555-555555555555',
        bucket: 'media-library',
        storagePath: 'brand/out.png',
      },
    });
    expect(saved.ok).toBe(true);
    for (const assetId of [outputAssetId, ASSET]) {
      expect(await resolvePhotoProject(context(), { brandId: BRAND, assetId })).toEqual({
        ok: true,
        value: PROJECT,
      });
    }
  });

  it('finds nothing in another brand', async () => {
    db.tables.canvas_workflows.push(photoRow());
    expect(await resolvePhotoProject(context(), { brandId: PROJECT, assetId: ASSET })).toEqual({
      ok: true,
      value: null,
    });
  });
});
