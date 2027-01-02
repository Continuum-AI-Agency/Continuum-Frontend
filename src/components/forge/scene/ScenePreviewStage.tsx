'use client';

import type { BlendOutput, ScenePreview } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import {
  FormatPreview,
  type PreviewFormat,
  previewFormats,
} from '@/components/forge/FormatPreview';
import { Button } from '@/components/ui/button';
import { sceneProblem } from '@/lib/library/sceneTemplates';

// The draft of the picked output, at that output's own shape. The output chips ARE the output
// picker. The previous draft stays up while the next is drawn — a blank well between every edit
// would hide exactly the change a person is judging.

/** Each output as a Forge format: its camera stands in for the comp, so twins read by name. */
export function sceneFormats(outputs: readonly BlendOutput[]): PreviewFormat[] {
  return previewFormats({
    outputs: outputs.map((output) => ({
      id: output.id,
      label: output.label,
      ratio: output.ratio,
      mediaType: output.mediaType,
      comp: { name: output.camera, width: output.width, height: output.height },
    })),
  });
}

export function ScenePreviewStage({
  outputs,
  outputId,
  onOutputChange,
  preview,
  wellClassName = 'h-[min(70vh,48rem)]',
  final = null,
}: {
  outputs: readonly BlendOutput[];
  outputId: string | null;
  onOutputChange: (outputId: string) => void;
  preview: {
    data: ScenePreview | undefined;
    error: unknown;
    updating: boolean;
    refetch: () => unknown;
  };
  wellClassName?: string;
  /** The picked output's last final render; shown instead of a draft when there is one. */
  final?: { node: ReactNode; at: string } | null;
}) {
  const translateUi = useUiTranslations('forge');

  const formats = useMemo(() => sceneFormats(outputs), [outputs]);
  if (!formats.length || !outputId) {
    return (
      <p className="p-3 text-xs text-muted-foreground">
        {translateUi('this_file_has_no_camera_that_render_57b9ddaa')}
      </p>
    );
  }
  const output = outputs.find((candidate) => candidate.id === outputId);
  const draft = preview.data;
  const problem = preview.error ? sceneProblem(preview.error).message : null;

  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
      <FormatPreview
        label={translateUi('scene_preview_163f864f')}
        formats={formats}
        value={outputId}
        onValueChange={onOutputChange}
        wellClassName={wellClassName}
        // A draft only LOWERS the samples the file stores. A file that stores none renders at
        // Cycles' own default, so its drafts are as slow as a final render.
        warning={(format) =>
          outputs.find((candidate) => candidate.id === format.id)?.samples === null
            ? translateUi('sceneSamplesHint')
            : null
        }
        frame={() =>
          final
            ? {
                mode: 'rendered',
                at: final.at,
                caption: translateUi('sceneLastFinalCaption', {
                  output: String(output?.label ?? outputId),
                }),
                node: final.node,
              }
            : draft
              ? {
                  mode: 'preview',
                  at: null,
                  basedOn: null,
                  pending: preview.updating,
                  badge: preview.updating
                    ? translateUi('sceneDraftUpdating')
                    : translateUi('sceneDraftBadge', {
                        width: String(draft.width),
                        height: String(draft.height),
                        cached: draft.cached ? 'yes' : 'no',
                      }),
                  caption:
                    output?.mediaType === 'video'
                      ? translateUi('scenePreviewOfFrame', { frame: String(draft.frame) })
                      : translateUi('sceneDraftCaption', {
                          output: String(output?.label ?? outputId),
                        }),
                  node: (
                    // biome-ignore lint/performance/noImgElement: a short-lived signed PNG the image optimizer cannot cache
                    <img
                      src={draft.url}
                      alt={translateUi('draft_preview_of_value0_70221a27', {
                        value0: String(output?.label ?? outputId),
                      })}
                      className="size-full object-contain"
                      data-cached={draft.cached || undefined}
                    />
                  ),
                }
              : {
                  mode: 'none',
                  message:
                    problem ??
                    (preview.updating
                      ? translateUi('drawing_a_draft_83aaedb8')
                      : translateUi('no_draft_yet_711e568f')),
                }
        }
      />
      {problem && !final ? (
        <p role="alert" className="m-0 flex items-center gap-2 text-xs text-destructive">
          {draft ? problem : null}
          <Button type="button" size="xs" variant="outline" onClick={() => void preview.refetch()}>
            {' '}
            {translateUi('try_the_draft_again_577cd6f6')}
          </Button>
        </p>
      ) : null}
    </div>
  );
}
