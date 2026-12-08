import { type LibraryMaster, MASTER_RENDITION_ROLE_PATTERN } from '@continuum/contracts';
import { z } from 'zod';

/** A delivery master's rendition row: what the playback route and library-share read. */
export type MasterRow = {
  role: string;
  mime_type: string;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  qc: unknown;
};

// Delivery masters (template-forge mastering, one per profile): download-only, never a source.
const MASTER_EXTENSIONS: Record<string, LibraryMaster['extension']> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'application/mxf': 'mxf',
};
// The parts of a template-forge.master/v1 manifest the menus show; the rest is ignored.
const masterManifestSchema = z.object({
  profile: z.object({ id: z.string().min(1), label: z.string().min(1).optional() }).optional(),
  artifact: z
    .object({
      loudness: z.object({ integrated: z.number().nullable().optional() }).nullable().optional(),
      qc: z.object({ state: z.string() }).optional(),
    })
    .optional(),
});

/** A master as the Library menu and the share page show it; null for a row that is not one. */
export function masterFromRow(row: MasterRow): Omit<LibraryMaster, 'signedUrl'> | null {
  const extension = MASTER_EXTENSIONS[row.mime_type];
  if (!MASTER_RENDITION_ROLE_PATTERN.test(row.role) || !extension) return null;
  const manifest = masterManifestSchema.safeParse(row.qc ?? {});
  const qc = manifest.success ? manifest.data : {};
  // The id lands in a file name, so anything but a plain slug falls back to the role's.
  const profileId =
    qc.profile?.id && /^[A-Za-z0-9._-]+$/.test(qc.profile.id)
      ? qc.profile.id
      : row.role.slice('master_'.length);
  const state = qc.artifact?.qc?.state;
  return {
    role: row.role,
    profileId,
    label: qc.profile?.label ?? profileId,
    extension,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    loudnessLufs: qc.artifact?.loudness?.integrated ?? null,
    qcPassed: state ? state === 'pass' : null,
  };
}
