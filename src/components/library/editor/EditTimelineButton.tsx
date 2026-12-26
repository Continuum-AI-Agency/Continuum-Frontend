'use client';

// Opens the Video Studio on a Library video, image or audio asset: the project bound to
// the asset, seeded with that asset on its first open. A video seeds the main track; an
// image (as an overlay) or audio (on an audio track) is placed by the add_clip op.

import { editorCommandBatchSchema, type MediaAsset } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Plus, Scissors, Spinner } from '@/components/icons';
import { EditPhotoButton } from '@/components/photo-studio/EditPhotoButton';
import { Button, buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { Link, useRouter } from '@/i18n/navigation';
import { studioVideoHref } from '@/lib/ai-studio/studioVideoHref';
import { runVideoEditorOp } from '@/lib/api/videoEditorOps.client';
import {
  applyVideoProjectCommands,
  createVideoProject,
  getVideoProject,
  resolveVideoProject,
} from '@/lib/api/videoProjects.client';

export type EditTimelineButtonProps = {
  brandId: string;
  asset: MediaAsset;
  onAssetChanged?: () => void;
};

export function EditTimelineButton({ brandId, asset, onAssetChanged }: EditTimelineButtonProps) {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('library');

  const router = useRouter();
  const { show } = useToast();
  const [opening, setOpening] = useState(false);

  if (asset.kind === 'file') return null;

  const openStudio = async () => {
    if (!asset.headVersionId) {
      show({
        title: translateUi('stored_version_unavailable_7bbc84a0'),
        description: translateUi('create_a_stored_version_before_edit_c8addeb3'),
        variant: 'warning',
      });
      return;
    }
    setOpening(true);
    try {
      const binding = { bindingType: 'library_asset' as const, externalId: asset.id };
      let projectId = await resolveVideoProject({ brandId, binding });
      let project = projectId ? await getVideoProject(projectId) : null;
      if (!project) {
        project = await createVideoProject({
          brandId,
          title: asset.title?.trim() || asset.fileName,
          width: asset.width ?? 1920,
          height: asset.height ?? 1080,
          binding,
        });
        projectId = project.projectId;
      }
      if (project.tracks.length === 0 && asset.kind !== 'video') {
        await runVideoEditorOp(project.projectId, 'add_clip', {
          assetId: asset.id,
          versionId: asset.headVersionId,
          atSec: 0,
        });
      } else if (project.tracks.length === 0) {
        const durationSec = Math.max(0.1, (asset.durationMs ?? 5_000) / 1_000);
        const issuedAt = new Date().toISOString();
        const batchId = crypto.randomUUID();
        const actor = { actorId: 'current-user', actorType: 'user' as const };
        await applyVideoProjectCommands(
          editorCommandBatchSchema.parse({
            batchId,
            projectId: project.projectId,
            sequenceId: project.sequenceId,
            idempotencyKey: `library-seed:${batchId}`,
            expectedRevision: project.revision,
            expectedFingerprint: project.fingerprint,
            atomic: true,
            issuedAt,
            actor,
            commands: [
              {
                commandId: crypto.randomUUID(),
                commandType: 'set_project_metadata',
                durationSec,
                idempotencyKey: `library-duration:${batchId}`,
                expectedRevision: project.revision,
                issuedAt,
                actor,
              },
              {
                commandId: crypto.randomUUID(),
                commandType: 'add_track',
                idempotencyKey: `library-track:${batchId}`,
                expectedRevision: project.revision,
                issuedAt,
                actor,
                track: {
                  id: 'video-main',
                  name: 'Main video',
                  kind: 'video',
                  order: 0,
                  enabled: true,
                  locked: false,
                  muted: false,
                  solo: false,
                  clips: [
                    {
                      id: `asset:${asset.id}`,
                      name: asset.title ?? asset.fileName,
                      kind: 'video',
                      timelineStartSec: 0,
                      durationSec,
                      enabled: true,
                      locked: false,
                      tags: ['library-source'],
                      source: {
                        sourceType: 'library_asset',
                        assetId: asset.id,
                        renditionId: asset.headVersionId,
                        sourceRole: 'primary',
                      },
                      sourceInSec: 0,
                      playbackRate: 1,
                      reverse: false,
                      transform: {
                        position: { x: 0.5, y: 0.5, unit: 'normalized' },
                        scaleX: 1,
                        scaleY: 1,
                        rotationDeg: 0,
                        anchorX: 0.5,
                        anchorY: 0.5,
                        opacity: 1,
                      },
                      crop: { left: 0, top: 0, right: 0, bottom: 0 },
                      blendMode: 'normal',
                      audioEnabled: true,
                      effects: [],
                      keyframes: [],
                    },
                  ],
                },
              },
            ],
          }),
        );
      }
      onAssetChanged?.();
      router.push(studioVideoHref({ projectId: project.projectId, origin: 'library' }));
    } catch (error) {
      show({
        title: translateUi('could_not_open_video_studio_6f9881eb'),
        description: uiErrorText(error),
        variant: 'error',
      });
    } finally {
      setOpening(false);
    }
  };

  return (
    <>
      <EditPhotoButton brandId={brandId} asset={asset} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={opening}
        onClick={() => void openStudio()}
      >
        {opening ? (
          <Spinner className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <Scissors className="size-3.5" aria-hidden />
        )}
        {asset.kind === 'video'
          ? translateUi('edit_video_fa924e29')
          : translateUi('edit_in_timeline_ddcbe08b')}
      </Button>
      <Link href="/studio/video/new" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
        <Plus className="size-3.5" aria-hidden /> {translateUi('new_edit_2e7779e8')}
      </Link>
    </>
  );
}
