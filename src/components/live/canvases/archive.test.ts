// The Archivo's lists (demo 2026-12-14): an archived board leaves the rail and an archived
// conversation leaves the sessions list; both are listed in the Archivo, newest first.

import { describe, expect, it } from 'bun:test';
import type { LiveCanvas, LiveSession } from '@continuum/contracts';
import { tabCanvases as railCanvases } from '../header/LiveTabs';
import { archivedSessionsOf } from './ArchiveDialog';

const canvas = (id: string, over: Partial<LiveCanvas> = {}): LiveCanvas => ({
  id,
  brandId: '11111111-1111-4111-8111-111111111111',
  name: id,
  kind: 'saved',
  locked: false,
  moduleIds: [],
  turn: 0,
  createdBy: null,
  createdAt: '2026-12-14T10:00:00.000Z',
  updatedAt: '2026-12-14T10:00:00.000Z',
  ...over,
});

const session = (id: string, archivedAt: string | null): LiveSession => ({
  id,
  agent: 'jaina',
  title: id,
  startedAt: '2026-12-14T09:00:00.000Z',
  lastActivityAt: '2026-12-14T09:00:00.000Z',
  status: 'done',
  moduleCount: 1,
  preview: '',
  archivedAt,
});

describe('the Archivo lists', () => {
  it('the rail keeps saved boards that are not archived (and an older payload with no mark)', () => {
    const listed = railCanvases([
      canvas('now', { kind: 'now' }),
      canvas('pagos'),
      canvas('viejo', { archivedAt: '2026-12-14T11:00:00.000Z' }),
      canvas('restaurado', { archivedAt: null }),
    ]);
    expect(listed.map((c) => c.id)).toEqual(['pagos', 'restaurado']);
  });

  it('lists only archived conversations, the last archived first', () => {
    const listed = archivedSessionsOf([
      session('a', null),
      session('b', '2026-12-14T10:00:00.000Z'),
      session('c', '2026-12-14T12:00:00.000Z'),
    ]);
    expect(listed.map((s) => s.id)).toEqual(['c', 'b']);
  });
});
