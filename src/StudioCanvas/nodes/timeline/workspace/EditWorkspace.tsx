'use client';

import {
  type EditorClip,
  type EditorProjectV2,
  type EditorTrack,
  editorRenderBlockers,
  PLATFORM_EXPORT_PRESETS,
  type PlatformExportPresetId,
  TEXT_TEMPLATES,
  type VideoEditorOpOutput,
  type VideoEditorPoolAsset,
} from '@continuum/contracts';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowDownToLine,
  ArrowLeft,
  AudioLines,
  Captions,
  ChevronDown,
  Clapperboard,
  Command as CommandIcon,
  Music,
  Redo2,
  Sparkles,
  Undo2,
  WavesHorizontal,
} from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/ToastProvider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { BriefDialog, type BriefSeed } from '@/components/video-studio/brief/BriefDialog';
import {
  briefOffered,
  placesAsset,
  placesFirstFootage,
  rememberBriefOffered,
} from '@/components/video-studio/brief/briefGoals';
import { VariantSwitcher } from '@/components/video-studio/brief/VariantSwitcher';
import { ExportDialog } from '@/components/video-studio/export/ExportDialog';
import {
  motionClipActions,
  motionPaletteGroups,
} from '@/components/video-studio/motion/motionActions';
import {
  type TemplatePlacement,
  TextTemplateShelf,
} from '@/components/video-studio/motion/TextTemplateShelf';
import {
  TRANSITION_LABELS,
  type TransitionInput,
} from '@/components/video-studio/motion/TransitionSeam';
import { MulticamPanel } from '@/components/video-studio/multicam/MulticamPanel';
import { ReducedPreviewNotice } from '@/components/video-studio/ReducedPreviewNotice';
import { GraphPoolPanel } from '@/components/video-studio/sources/GraphPoolPanel';
import { QuickStartPanel } from '@/components/video-studio/sources/QuickStartPanel';
import {
  VIDEO_STUDIO_ASSET_DRAG_TYPE,
  type VideoStudioContext,
} from '@/components/video-studio/types';
import { Link } from '@/i18n/navigation';
import { runVideoEditorOp } from '@/lib/api/videoEditorOps.client';
import { cn } from '@/lib/utils';
import { useStudioMetadata } from '@/StudioCanvas/hooks/useStudioMetadata';
import type { TimelineInputSource } from '../../../types';
import { orderedVideoClips, precomposeClipsOperation } from '../editorProjectV2AssemblyModel';
import { probeAudioDuration, probeVideoDuration } from '../mediaProbe';
import { libraryVersionKey, useExactPreviewUrls } from '../useClipPreviewUrls';
import {
  editorDialogIsOpen,
  TIMELINE_SHORTCUT_KEYS,
  type TimelineShortcut,
  useTimelineKeymap,
} from '../useTimelineKeymap';
import { AudioMixer } from './AudioMixer';
import { CommandPalette, type PaletteAction } from './CommandPalette';
import { EditStage } from './EditStage';
import { EditTimeline, type TimelineDrop } from './EditTimeline';
import { timelineEditLabel } from './editLabels';
import { importMediaFile } from './importMedia';
import { type ImportInFlight, MediaPanel, projectSources } from './MediaPanel';
import { createPlayheadStore, useSettledPlayhead } from './playheadStore';
import {
  addMarkerEdit,
  addTrackDraft,
  addTrackEdit,
  type ClipRef,
  canvasStartingCut,
  deleteClipsEdit,
  duplicateClipsEdit,
  type EditBuild,
  findClip,
  type LaneKind,
  laneKindForAsset,
  mainHasGap,
  mainVideoTrack,
  pasteClipsEdit,
  placeAssetEdit,
  removeTrackEdit,
  replaceClipEdit,
  splitEdit,
  type TimelineEdit,
  trackStateEdit,
  trimToPlayheadEdit,
} from './timelineEdits';
import type { EditorProjectController } from './useEditorProject';
import { useTimelineMode } from './useTimelineMode';
import { WorkspaceInspector } from './WorkspaceInspector';

// Stable: the preview-URL hook re-runs whenever its pool changes identity.
const NO_POOL: TimelineInputSource[] = [];

// The heavy docks re-render only when their own inputs change, never on a playhead move.
const Inspector = memo(WorkspaceInspector);
const Media = memo(MediaPanel);
const Palette = memo(CommandPalette);
const AgentPanel = lazy(async () => ({
  default: memo(
    (await import('@/components/video-studio/agent/EditorAgentPanel')).EditorAgentPanel,
  ),
}));
const GraphPanel = memo(GraphPoolPanel);
const GeneratePanel = memo(QuickStartPanel);
const TextShelf = memo(TextTemplateShelf);

const errorText = (error: unknown, fallback: string): string =>
  error instanceof Error ? error.message : fallback;

const acceptsDrag = (event: React.DragEvent) =>
  event.dataTransfer.types.includes('Files') ||
  event.dataTransfer.types.includes(VIDEO_STUDIO_ASSET_DRAG_TYPE);

/** ⌘C copies clips only when clips are selected and no text is — text copy stays native. */
const hasTextSelection = () => (window.getSelection()?.toString() ?? '').length > 0;

/**
 * Edit mode: CapCut's layout over the durable project. Media | Graph | Generate on the
 * left, the stage in the middle, Inspector | Agent on the right, the timeline below.
 * Every change is a committed revision — this page's edits, the quick ops, the agent and
 * MCP all land on the same history, and the realtime subscription keeps it live.
 *
 * The playhead lives in a store, not in this component's state: only the stage, the
 * playhead line and the clock follow it every frame. Actions read it when they run.
 */
export function EditWorkspace({
  controller,
  brandId,
  origin,
  productionAvailable,
  inPane = false,
  onOpenProduction,
  onClose,
  onUseOutput,
}: {
  controller: EditorProjectController & {
    project: NonNullable<EditorProjectController['project']>;
  };
  brandId: string;
  origin: 'canvas' | 'library';
  productionAvailable: boolean;
  inPane?: boolean;
  onOpenProduction: () => void;
  onClose?: () => void;
  onUseOutput?: (status: VideoEditorOpOutput<'export_status'>) => Promise<void>;
}) {
  const registryText = useStudioMetadata();

  const translateUi = useUiTranslations('studio');
  const locale = useUiLocale();
  const editLabel = useCallback(
    (label: string) => timelineEditLabel(label, translateUi, locale),
    [translateUi, locale],
  );

  const { project, apply, runOp, undo, redo, canUndo, canRedo, busy, refresh } = controller;
  const { show } = useToast();
  const [store] = useState(createPlayheadStore);
  const settledSec = useSettledPlayhead(store);
  const [mode, setMode] = useTimelineMode();
  const [selection, setSelection] = useState<string[]>([]);
  const [leftTab, setLeftTab] = useState('media');
  const [rightTab, setRightTab] = useState('inspector');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [briefSeed, setBriefSeed] = useState<BriefSeed | null>(null);
  const [variantsRead, setVariantsRead] = useState(0);
  const [draftRunning, setDraftRunning] = useState(false);
  const [importing, setImporting] = useState<ImportInFlight[]>([]);
  const [imported, setImported] = useState<VideoEditorPoolAsset[]>([]);
  const [sourceDurations, setSourceDurations] = useState<ReadonlyMap<string, number>>(new Map());
  const clipboard = useRef<ClipRef[]>([]);
  // Stable callbacks read the latest selection and project through these.
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const projectRef = useRef<EditorProjectV2>(project);
  projectRef.current = project;

  const urls = useExactPreviewUrls(project, brandId, NO_POOL);

  // A clip that vanished (split, ripple, an agent edit) drops out of the selection.
  useEffect(() => {
    setSelection((current) => {
      const kept = current.filter((id) => findClip(project, id));
      return kept.length === current.length ? current : kept;
    });
  }, [project]);

  const openBrief = useCallback((seed: BriefSeed | null = null) => {
    setBriefSeed(seed);
    setBriefOpen(true);
  }, []);
  // The first footage THIS page places (drop, recording, Library import) offers the Brief,
  // once per project, as soon as the placed clip is on screen — but never over another
  // dialog or a running agent turn. Clips that arrive over realtime never set `offerFor`.
  const offerFor = useRef<string | null>(null);
  const agentRunning = useRef(false);
  const onAgentRunning = useCallback((running: boolean) => {
    agentRunning.current = running;
  }, []);
  useEffect(() => {
    const assetId = offerFor.current;
    if (!assetId || !placesAsset(project, assetId)) return;
    offerFor.current = null;
    if (project.brief || briefOffered(project.projectId)) return;
    if (agentRunning.current || editorDialogIsOpen()) return;
    rememberBriefOffered(project.projectId);
    openBrief();
  }, [openBrief, project]);

  // Source lengths bound trim handles; probe each asset once off its preview URL.
  useEffect(() => {
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (!('source' in clip) || clip.source.sourceType !== 'library_asset') continue;
        if (clip.kind === 'overlay' && clip.mediaKind === 'image') continue;
        const assetId = clip.source.assetId;
        const versionId = clip.source.renditionId ?? '';
        const key = libraryVersionKey(assetId, versionId);
        const url = urls.get(clip.id);
        if (!url || sourceDurations.has(key)) continue;
        const known = imported.find(
          (asset) => asset.assetId === assetId && asset.versionId === versionId,
        )?.durationSec;
        const probe = known
          ? Promise.resolve(known)
          : (clip.kind === 'audio' ? probeAudioDuration(url) : probeVideoDuration(url)).catch(
              () => 0,
            );
        void probe.then((seconds) => {
          if (seconds > 0) setSourceDurations((current) => new Map(current).set(key, seconds));
        });
        setSourceDurations((current) =>
          current.has(key) ? current : new Map(current).set(key, 0),
        );
      }
    }
  }, [imported, project, sourceDurations, urls]);
  const sourceDurationFor = useCallback(
    (clipId: string) => {
      const clip = findClip(projectRef.current, clipId)?.clip;
      if (!clip || !('source' in clip) || clip.source.sourceType !== 'library_asset') {
        return undefined;
      }
      return (
        sourceDurations.get(
          libraryVersionKey(clip.source.assetId, clip.source.renditionId ?? ''),
        ) || undefined
      );
    },
    [sourceDurations],
  );
  const previewUrlFor = useCallback((clipId: string) => urls.get(clipId), [urls]);

  // Placed here rather than by a server op: a file that had to upload first, on the project as
  // it stands then, and anything `add_clip` would pack against its neighbours.
  const placeImported = useCallback(
    (
      asset: VideoEditorPoolAsset,
      at?: { atSec?: number; trackId?: string; newTrack?: boolean },
      onPlaced?: (edit: TimelineEdit) => void,
    ) => {
      const build = (current: EditorProjectV2): TimelineEdit | null => {
        if (placesFirstFootage(current, asset)) offerFor.current = asset.assetId;
        const atSec = at?.atSec ?? store.getSec();
        if (!at?.newTrack) {
          return placeAssetEdit(current, asset, { atSec, trackId: at?.trackId }, mode);
        }
        const add = addTrackDraft(current, laneKindForAsset(asset));
        if (add.commandType !== 'add_track') return null;
        const placed = placeAssetEdit(
          { ...current, tracks: [...current.tracks, add.track] },
          asset,
          { atSec, trackId: add.track.id },
          mode,
        );
        return { label: placed.label, forward: [add, ...placed.forward] };
      };
      return apply((current) => {
        const edit = build(current);
        if (edit) onPlaced?.(edit);
        return edit;
      });
    },
    [apply, mode, store],
  );

  // An asset already in the Library (the Media tab, the Graph pool, a drag) is placed by
  // the same `add_clip` op the agent and MCP use. One at a time: a multi-pick lands in order.
  // That op packs the main track, so authored times (free mode, or a gap already there) are
  // placed from here instead.
  const placements = useRef<Promise<void>>(Promise.resolve());
  const addAsset = useCallback(
    (
      asset: VideoEditorPoolAsset,
      at?: { atSec?: number; trackId?: string; newTrack?: boolean },
    ) => {
      const place = async () => {
        const current = projectRef.current;
        const lane = current.tracks.find((track) => track.id === at?.trackId);
        const kind = laneKindForAsset(asset);
        const onMain =
          kind === 'video' &&
          !at?.newTrack &&
          (lane?.kind !== 'video' || lane.id === mainVideoTrack(current)?.id);
        if (mode === 'free' || (onMain && mainHasGap(current))) {
          // An unpinned version cannot export, and a guessed length would be a wrong cut.
          const pinned = Boolean(asset.versionId && (asset.durationSec || asset.kind === 'image'));
          if (pinned) {
            let placedId: string | undefined;
            const landed = await placeImported(asset, at, (edit) => {
              const upsert = edit.forward.find((draft) => draft.commandType === 'upsert_clip');
              placedId = upsert?.clip.id;
            });
            if (landed && placedId) setSelection([placedId]);
            else if (offerFor.current === asset.assetId) offerFor.current = null;
            return;
          }
          if (onMain) {
            show({
              title: translateUi('could_not_add_value0_1e1a11d7', { value0: String(asset.title) }),
              description: translateUi('this_video_has_no_saved_version_or__639af8cc'),
              variant: 'error',
            });
            return;
          }
        }
        if (placesFirstFootage(current, asset)) offerFor.current = asset.assetId;
        try {
          const output = await runOp('add_clip', {
            assetId: asset.assetId,
            ...(asset.versionId ? { versionId: asset.versionId } : {}),
            atSec: Math.max(0, at?.atSec ?? store.getSec()),
            ...(lane && lane.kind === kind ? { trackId: lane.id } : {}),
            ...(at?.newTrack ? { newTrack: true } : {}),
          });
          setSelection([output.clipId]);
        } catch (error) {
          if (offerFor.current === asset.assetId) offerFor.current = null;
          show({
            title: translateUi('could_not_add_value0_1e1a11d7', { value0: String(asset.title) }),
            description: errorText(error, translateUi('timelineRequestFailed')),
            variant: 'error',
          });
        }
      };
      const next = placements.current.then(place);
      placements.current = next;
      return next;
    },
    [mode, placeImported, runOp, show, store, translateUi],
  );

  // The canvas node already counts what is wired into it ("4 inputs · 4 clips"), but those
  // clips sat only in the Graph tab, so an edit opened from the canvas read as empty and
  // people re-uploaded them (Airtable #405). An empty edit starts from them, once per open.
  const seededFromCanvas = useRef(false);
  const workspaceOpen = useRef(false);
  useEffect(() => {
    workspaceOpen.current = true;
    return () => {
      workspaceOpen.current = false;
    };
  }, []);
  useEffect(() => {
    if (origin !== 'canvas' || seededFromCanvas.current) return;
    seededFromCanvas.current = true;
    const initial = projectRef.current;
    if (initial.production.shots.length || initial.tracks.some((track) => track.clips.length)) {
      return;
    }
    void (async () => {
      const { assets } = await runOp('get_pool', {});
      if (!workspaceOpen.current) return;
      await apply((current) =>
        workspaceOpen.current && current.projectId === initial.projectId
          ? canvasStartingCut(current, assets)
          : null,
      );
    })().catch((error) => {
      if (!workspaceOpen.current) return;
      show({
        title: translateUi('could_not_add_the_clips_wired_on_th_51bd513b'),
        description: errorText(error, translateUi('timelineRequestFailed')),
        variant: 'error',
      });
    });
  }, [apply, origin, runOp, show, translateUi]);

  const importFiles = useCallback(
    (files: readonly File[], at?: { atSec: number; trackId?: string }) => {
      let offset = 0;
      for (const file of files) {
        const id = crypto.randomUUID();
        setImporting((current) => [...current, { id, name: file.name }]);
        const placeAt = at ? { ...at, atSec: at.atSec + offset } : undefined;
        offset += 0.001;
        void importMediaFile(brandId, file)
          .then(async (asset) => {
            setImported((current) => [...current, asset]);
            await placeImported(asset, placeAt);
          })
          .catch((error) =>
            show({
              title: translateUi('could_not_import_value0_ec2b3e9a', { value0: String(file.name) }),
              description: errorText(error, translateUi('timelineRequestFailed')),
              variant: 'error',
            }),
          )
          .finally(() => setImporting((current) => current.filter((item) => item.id !== id)));
      }
    },
    [placeImported, brandId, show, translateUi],
  );

  /** Motion ops report only failure; success is on the stage and the timeline already. */
  const runQuiet = useCallback(
    async <T,>(label: string, run: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await run();
      } catch (error) {
        show({
          title: translateUi('value0_failed_afc83119', { value0: editLabel(label) }),
          description: errorText(error, translateUi('timelineRequestFailed')),
          variant: 'error',
        });
        return undefined;
      }
    },
    [show, translateUi, editLabel],
  );

  const placeTemplate = useCallback(
    async (placement: TemplatePlacement, atSec?: number) => {
      const template = TEXT_TEMPLATES[placement.template];
      const output = await runQuiet(`Add ${template.label}`, () =>
        runOp('add_text', {
          template: placement.template,
          text: placement.text,
          ...(placement.secondaryText ? { secondaryText: placement.secondaryText } : {}),
          startSec: Math.max(0, atSec ?? store.getSec()),
          durationSec: template.defaultDurationSec,
        }),
      );
      if (!output) return;
      setSelection([output.clipId]);
      setRightTab('inspector');
    },
    [runOp, runQuiet, store],
  );
  const onPlaceTemplate = useCallback(
    (placement: TemplatePlacement) => void placeTemplate(placement),
    [placeTemplate],
  );

  const onDrop = useCallback(
    (drop: TimelineDrop, at: { atSec: number; trackId?: string }) => {
      if (drop.kind === 'asset') void addAsset(drop.asset, at);
      else if (drop.kind === 'template') void placeTemplate(drop.placement, at.atSec);
      else importFiles(drop.files, at);
    },
    [addAsset, importFiles, placeTemplate],
  );

  const addTransition = useCallback(
    (input: TransitionInput) =>
      void runQuiet(TRANSITION_LABELS[input.type], () => runOp('add_transition', input)),
    [runOp, runQuiet],
  );

  const quickOp = useCallback(
    async (label: string, run: () => Promise<unknown>) => {
      try {
        const output = (await run()) as { commit?: { summary?: string } } | undefined;
        show({
          title: editLabel(label),
          description: output?.commit?.summary ?? translateUi('done_ed251864'),
        });
      } catch (error) {
        show({
          title: translateUi('value0_failed_afc83119', { value0: editLabel(label) }),
          description: errorText(error, translateUi('timelineRequestFailed')),
          variant: 'error',
        });
      }
    },
    [show, translateUi, editLabel],
  );
  const detectBeats = useCallback(
    (clipId?: string) =>
      quickOp('Detect beats', () =>
        runOp('get_beats', {
          ...(clipId ? { clipId } : {}),
          force: projectRef.current.markers.some((marker) => marker.kind === 'beat'),
        }),
      ),
    [quickOp, runOp],
  );
  const cutPauses = useCallback(
    (clipId?: string) =>
      quickOp('Cut pauses', () => runOp('cut_silence', clipId ? { clipId } : {})),
    [quickOp, runOp],
  );
  const autoCaptions = useCallback(
    () => quickOp('Auto-captions', () => runOp('set_captions', {})),
    [quickOp, runOp],
  );
  const cutOnBeat = useCallback(() => {
    const primary = projectRef.current.tracks
      .filter((track) => track.kind === 'video' && track.enabled)
      .sort((a, b) => a.order - b.order)[0];
    const selected = primary?.clips.filter((clip) => selectionRef.current.includes(clip.id)) ?? [];
    const sources = selected.length ? selected : (primary?.clips ?? []);
    return quickOp('Quick cuts', () =>
      runOp('beat_cut', {
        mode: sources.length === 1 ? 'jump_cuts' : 'switch_shots',
        everyNBeats: 0.5,
        clipIds: sources.map((clip) => clip.id),
      }),
    );
  }, [quickOp, runOp]);
  const setFormat = useCallback(
    (preset: PlatformExportPresetId) =>
      quickOp(`Format: ${PLATFORM_EXPORT_PRESETS[preset].label}`, () =>
        runOp('set_format', { preset }),
      ),
    [quickOp, runOp],
  );

  const deleteClips = useCallback(
    (ids: readonly string[], ripple: boolean) => {
      setSelection([]);
      void apply((current) => deleteClipsEdit(current, ids, ripple, mode));
    },
    [apply, mode],
  );

  // Every action reads the playhead and selection when it runs, so none of these closures
  // goes stale and none needs rebuilding while playback moves.
  const shortcuts = useMemo(
    (): Partial<Record<TimelineShortcut, () => boolean | undefined | void>> => ({
      togglePlay: () => store.toggle(),
      shuttleBack: () => {
        store.pause();
        store.seek(Math.max(0, store.getSec() - 1));
      },
      pause: () => store.pause(),
      shuttleForward: () => store.play(),
      split: () =>
        void apply((current) => splitEdit(current, selectionRef.current, store.getSec())),
      trimStartToPlayhead: () =>
        void apply((current) =>
          trimToPlayheadEdit(current, selectionRef.current, 'start', store.getSec(), mode),
        ),
      trimEndToPlayhead: () =>
        void apply((current) =>
          trimToPlayheadEdit(current, selectionRef.current, 'end', store.getSec(), mode),
        ),
      rippleDelete: () => deleteClips(selectionRef.current, true),
      undo: () => void undo(),
      redo: () => void redo(),
      copy: () => {
        if (selectionRef.current.length === 0 || hasTextSelection()) return false;
        clipboard.current = selectionRef.current.flatMap(
          (id) => findClip(projectRef.current, id) ?? [],
        );
        return undefined;
      },
      paste: () =>
        void apply((current) =>
          pasteClipsEdit(current, clipboard.current, store.getSec(), 'Paste', mode),
        ),
      duplicate: () =>
        void apply((current) => duplicateClipsEdit(current, selectionRef.current, mode)),
      palette: () => setPaletteOpen(true),
      marker: () => void apply((current) => addMarkerEdit(current, store.getSec())),
      deselect: () => setSelection([]),
    }),
    [apply, deleteClips, mode, redo, store, undo],
  );
  // Backspace does what the mode's plain delete does; the Ripple delete button always ripples.
  const keyHandlers = useMemo(
    () => ({
      ...shortcuts,
      rippleDelete: () => deleteClips(selectionRef.current, mode === 'magnetic'),
    }),
    [deleteClips, mode, shortcuts],
  );
  useTimelineKeymap({
    inPane,
    enabled: !paletteOpen && !exportOpen && !briefOpen,
    getPlayheadSec: store.getSec,
    totalSec: project.durationSec,
    onSeek: store.seek,
    handlers: keyHandlers,
  });
  const onShortcut = useCallback(
    (shortcut: TimelineShortcut) => void shortcuts[shortcut]?.(),
    [shortcuts],
  );

  // A clip's menu acts on the selection when the clip is part of it, else on that clip.
  const clipActions = useMemo(() => {
    const targetsFor = (clipId: string) =>
      selectionRef.current.includes(clipId) ? selectionRef.current : [clipId];
    return {
      split: (clipId: string) =>
        void apply((current) => splitEdit(current, targetsFor(clipId), store.getSec())),
      rippleDelete: (clipId: string) => deleteClips(targetsFor(clipId), true),
      deleteLeaveGap: (clipId: string) => deleteClips(targetsFor(clipId), false),
      copy: (clipId: string) => {
        clipboard.current = targetsFor(clipId).flatMap(
          (id) => findClip(projectRef.current, id) ?? [],
        );
      },
      duplicate: (clipId: string) =>
        void apply((current) => duplicateClipsEdit(current, targetsFor(clipId), mode)),
      toggleClipAudio: (clipId: string) =>
        void apply((current) => {
          const clip = findClip(current, clipId)?.clip;
          return clip?.kind === 'video'
            ? replaceClipEdit(
                current,
                { ...clip, audioEnabled: !clip.audioEnabled },
                'Toggle clip audio',
              )
            : null;
        }),
      cutPauses: (clipId: string) => void cutPauses(clipId),
      detectBeats: (clipId: string) => void detectBeats(clipId),
      ...motionClipActions({
        targetsFor,
        clipOf: (id) => findClip(projectRef.current, id)?.clip,
        getPlayheadSec: store.getSec,
        runOp,
        runQuiet,
        ui: { t: translateUi, metadata: registryText },
      }),
    };
  }, [
    apply,
    cutPauses,
    deleteClips,
    detectBeats,
    mode,
    runOp,
    runQuiet,
    store,
    registryText,
    translateUi,
  ]);

  const onAddTrack = useCallback(
    (kind: LaneKind) => void apply((current) => addTrackEdit(current, kind)),
    [apply],
  );
  const onTrackState = useCallback(
    (track: EditorTrack, state: { muted?: boolean; locked?: boolean; enabled?: boolean }) =>
      void apply((current) => trackStateEdit(current, track.id, state)),
    [apply],
  );
  const onRemoveTrack = useCallback(
    (track: EditorTrack) =>
      void apply((current) => {
        const latest = current.tracks.find((candidate) => candidate.id === track.id);
        return latest ? removeTrackEdit(latest) : null;
      }),
    [apply],
  );
  const onDetectBeats = useCallback(() => void detectBeats(), [detectBeats]);
  const onAddMarker = useCallback(() => void shortcuts.marker?.(), [shortcuts]);
  const onDeselect = useCallback(() => setSelection([]), []);
  const onEdit = useCallback(
    (build: EditBuild) =>
      void apply((current) => (typeof build === 'function' ? build(current, mode) : build)),
    [apply, mode],
  );

  const refreshProject = useCallback(async () => {
    await refresh();
  }, [refresh]);
  const addAssetToTimeline = useCallback(
    (asset: VideoEditorPoolAsset, atSec?: number) =>
      addAsset(asset, atSec === undefined ? undefined : { atSec }),
    [addAsset],
  );
  const studio = useMemo(
    (): VideoStudioContext => ({
      projectId: project.projectId,
      brandId,
      project,
      selection: { clipIds: selection },
      playheadSec: settledSec,
      runOp,
      refresh: refreshProject,
      seek: store.seek,
      addAssetToTimeline,
    }),
    [addAssetToTimeline, brandId, project, refreshProject, runOp, selection, settledSec, store],
  );

  const blockers = editorRenderBlockers(project);
  const presetId = project.exportSettings.presetId as PlatformExportPresetId | undefined;
  const formatLabel =
    presetId && presetId in PLATFORM_EXPORT_PRESETS
      ? registryText(PLATFORM_EXPORT_PRESETS[presetId].label)
      : `${project.canvas.width}×${project.canvas.height}`;
  const sources = useMemo(() => projectSources(project, imported), [imported, project]);
  const previewForAsset = useCallback(
    (asset: VideoEditorPoolAsset) => {
      const clip = projectRef.current.tracks
        .flatMap((track): EditorClip[] => track.clips)
        .find(
          (candidate) =>
            'source' in candidate &&
            candidate.source.sourceType === 'library_asset' &&
            candidate.source.assetId === asset.assetId &&
            (!asset.versionId || candidate.source.renditionId === asset.versionId),
        );
      return clip ? urls.get(clip.id) : undefined;
    },
    [urls],
  );
  const onDrafted = useCallback(() => setVariantsRead((count) => count + 1), []);
  // A variant opened a moment ago may not have read its siblings yet, and its switcher then
  // counts only itself: redrafting "all" would quietly redraft one. Count them here.
  const redraft = useCallback(
    (variants: number) => {
      const { brief, projectId } = projectRef.current;
      if (!brief) return;
      void runVideoEditorOp(projectId, 'list_variants', {})
        .then((listed) => listed.variants.length)
        .catch(() => 0)
        .then((siblings) =>
          // Synchronous, like the click it answers: the dialog seeds itself as it opens.
          flushSync(() => openBrief({ ...brief, variants: Math.max(variants, siblings) })),
        );
    },
    [openBrief],
  );
  const onImportFiles = useCallback((files: File[]) => importFiles(files), [importFiles]);
  const onAddAsset = useCallback(
    (asset: VideoEditorPoolAsset, options?: { newTrack?: boolean }) =>
      void addAsset(asset, options),
    [addAsset],
  );

  const canExport = blockers.length === 0;
  const hasSelection = selection.length > 0;
  const selectedId = selection.length === 1 ? selection[0] : undefined;
  const selectedClip = selectedId ? findClip(project, selectedId)?.clip : undefined;
  const transitionsFromSelected =
    !mainHasGap(project) &&
    orderedVideoClips(mainVideoTrack(project))
      .slice(0, -1)
      .some((clip) => clip.id === selectedId);
  const paletteGroups = useMemo((): Array<{ heading: string; actions: PaletteAction[] }> => {
    const key = TIMELINE_SHORTCUT_KEYS;
    const run = (shortcut: TimelineShortcut) => () => void shortcuts[shortcut]?.();
    return [
      {
        heading: translateUi('timeline_9dcff98e'),
        actions: [
          {
            id: 'play',
            label: translateUi('play_pause_d42bcb22'),
            shortcut: key.togglePlay,
            run: run('togglePlay'),
          },
          {
            id: 'split',
            label: translateUi('split_at_playhead_c4a4b9c3'),
            shortcut: key.split,
            run: run('split'),
          },
          {
            id: 'trim-start',
            label: translateUi('trim_start_to_playhead_cde78870'),
            shortcut: key.trimStartToPlayhead,
            run: run('trimStartToPlayhead'),
          },
          {
            id: 'trim-end',
            label: translateUi('trim_end_to_playhead_8cd297c2'),
            shortcut: key.trimEndToPlayhead,
            run: run('trimEndToPlayhead'),
          },
          {
            id: 'ripple',
            label: translateUi('ripple_delete_selection_8af78f4f'),
            shortcut: mode === 'magnetic' ? key.rippleDelete : undefined,
            disabled: !hasSelection,
            run: run('rippleDelete'),
          },
          ...(mode === 'free'
            ? [
                {
                  id: 'lift',
                  label: translateUi('delete_leave_gap_51283952'),
                  shortcut: key.rippleDelete,
                  disabled: !hasSelection,
                  run: () => deleteClips(selectionRef.current, false),
                },
              ]
            : []),
          {
            id: 'copy',
            label: translateUi('copy_selection_63a5c4dc'),
            shortcut: key.copy,
            disabled: !hasSelection,
            run: run('copy'),
          },
          {
            id: 'paste',
            label: translateUi('paste_at_playhead_a0dfec15'),
            shortcut: key.paste,
            run: run('paste'),
          },
          {
            id: 'duplicate',
            label: translateUi('duplicate_selection_907adf3e'),
            shortcut: key.duplicate,
            disabled: !hasSelection,
            run: run('duplicate'),
          },
          {
            id: 'marker',
            label: translateUi('add_marker_at_playhead_1e77d8db'),
            shortcut: key.marker,
            run: run('marker'),
          },
          {
            id: 'undo',
            label: translateUi('undo_a8283ade'),
            shortcut: key.undo,
            disabled: !canUndo,
            run: run('undo'),
          },
          {
            id: 'redo',
            label: translateUi('redo_74273989'),
            shortcut: key.redo,
            disabled: !canRedo,
            run: run('redo'),
          },
          ...(['video', 'overlay', 'text', 'caption', 'audio'] as const).map((kind) => ({
            id: `track-${kind}`,
            label: translateUi('add_value0_track_1def92d9', {
              value0: String(kind === 'caption' ? 'captions' : kind),
            }),
            run: () => onAddTrack(kind),
          })),
        ],
      },
      {
        heading: 'Quick edits',
        actions: [
          {
            id: 'cut-pauses',
            label: translateUi('cut_pauses_ded96bea'),
            run: () => void cutPauses(),
          },
          {
            id: 'captions',
            label: translateUi('auto_captions_90ab215c'),
            run: () => void autoCaptions(),
          },
          {
            id: 'beat-cut',
            label: translateUi('quick_cuts_on_the_beat_f0077c4e'),
            run: () => void cutOnBeat(),
          },
          {
            id: 'beats',
            label: translateUi('detect_beats_a8d9bcb5'),
            run: () => void detectBeats(),
          },
        ],
      },
      ...motionPaletteGroups({
        selectedClip,
        transitionsToNext: transitionsFromSelected,
        actions: clipActions,
        placeTemplate: onPlaceTemplate,
        openTextTab: () => setLeftTab('text'),
        ui: { t: translateUi, metadata: registryText },
      }),
      {
        heading: translateUi('format_2f343666'),
        actions: Object.values(PLATFORM_EXPORT_PRESETS).map((preset) => ({
          id: `format-${preset.id}`,
          label: translateUi('format_for_value0_value1_value2_0458da0c', {
            value0: String(registryText(preset.label)),
            value1: String(preset.width),
            value2: String(preset.height),
          }),
          run: () => void setFormat(preset.id),
        })),
      },
      {
        heading: translateUi('project_98595978'),
        actions: [
          {
            id: 'first-cut',
            label: translateUi('first_cut_from_a_brief_c605f7c9'),
            run: () => openBrief(),
          },
          {
            id: 'export',
            label: translateUi('export_4a4c59c5'),
            disabled: !canExport,
            run: () => setExportOpen(true),
          },
          ...(inPane
            ? []
            : [
                {
                  id: 'agent',
                  label: translateUi('ask_the_agent_1805e2f1'),
                  run: () => setRightTab('agent'),
                },
              ]),
          {
            id: 'generate',
            label: translateUi('generate_media_279349a3'),
            run: () => setLeftTab('generate'),
          },
          ...(productionAvailable
            ? [
                {
                  id: 'production',
                  label: translateUi('open_production_mode_fd272431'),
                  run: onOpenProduction,
                },
              ]
            : []),
        ],
      },
    ];
  }, [
    autoCaptions,
    canExport,
    canRedo,
    canUndo,
    clipActions,
    cutOnBeat,
    cutPauses,
    deleteClips,
    detectBeats,
    hasSelection,
    inPane,
    mode,
    onAddTrack,
    onOpenProduction,
    onPlaceTemplate,
    openBrief,
    productionAvailable,
    selectedClip,
    setFormat,
    shortcuts,
    transitionsFromSelected,
    translateUi,
    registryText,
  ]);

  const toolbarExtra = useMemo(
    () => (
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 text-xs"
          onClick={() => void cutPauses()}
        >
          <AudioLines className="size-3.5" /> {translateUi('cut_pauses_ded96bea')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 text-xs"
          onClick={() => void autoCaptions()}
        >
          <Captions className="size-3.5" /> {translateUi('auto_captions_90ab215c')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 text-xs"
          onClick={() => void cutOnBeat()}
        >
          <Music className="size-3.5" /> {translateUi('quick_cuts_86dbac6a')}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" />}
          >
            <Clapperboard className="size-3.5" /> {translateUi('collage_78842cd4')}{' '}
            <ChevronDown className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {(['stack', 'side_by_side', 'grid'] as const).map((layout) => (
              <DropdownMenuItem
                key={layout}
                onSelect={() => {
                  const ids = selectionRef.current;
                  void quickOp('Collage', () =>
                    runOp('collage', { clipIds: ids, layout, atSec: store.getSec() }),
                  );
                }}
              >
                {layout === 'stack'
                  ? translateUi('film_strips_f8cddc4d')
                  : layout === 'side_by_side'
                    ? translateUi('side_by_side_a3d7b387')
                    : translateUi('four_panel_grid_907d504f')}
              </DropdownMenuItem>
            ))}
            <div className="px-2 py-1 text-xs text-muted-foreground">
              {translateUi('select_2_4_picture_clips_first_31fd98f3')}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 text-xs"
          onClick={() => void detectBeats()}
        >
          <WavesHorizontal className="size-3.5" /> {translateUi('beats_b886ee35')}
        </Button>
      </div>
    ),
    [autoCaptions, cutOnBeat, cutPauses, detectBeats, quickOp, runOp, store, translateUi],
  );

  const inspector = (
    <Inspector
      project={project}
      clipId={selectedId}
      previewUrl={selectedId ? urls.get(selectedId) : undefined}
      sourceDurationSec={selectedId ? sourceDurationFor(selectedId) : undefined}
      onEdit={onEdit}
      runOp={runOp}
      store={store}
      onDeselect={onDeselect}
    />
  );
  const key = TIMELINE_SHORTCUT_KEYS;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drop anywhere to import; the Media tab's Import button is the keyboard path.
    <div
      className="flex h-[var(--app-content-h)] min-h-[600px] w-full flex-col overflow-hidden bg-background"
      data-testid="video-studio-edit"
      onDragOver={(event) => {
        if (!acceptsDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(event) => {
        if (!acceptsDrag(event)) return;
        event.preventDefault();
        const payload = event.dataTransfer.getData(VIDEO_STUDIO_ASSET_DRAG_TYPE);
        if (payload) return;
        importFiles([...event.dataTransfer.files]);
      }}
    >
      <header className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-border/60 px-3 py-2">
        {onClose ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={onClose}
            aria-label={translateUi('backToOrigin', { origin })}
          >
            <ArrowLeft className="size-4" />
          </Button>
        ) : (
          <Link
            href={origin === 'library' ? '/library' : '/ai-studio'}
            className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-8')}
            aria-label={translateUi('backToOrigin', { origin })}
          >
            <ArrowLeft className="size-4" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold tracking-tight">{project.title}</h1>
          <p className="text-2xs text-muted-foreground" data-testid="project-revision">
            {translateUi('revision_2e516d68')} {project.revision}
            {busy ? ` · ${editLabel(busy).replaceAll('_', ' ')}…` : ''}
          </p>
        </div>
        <div className="ml-2 flex items-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label={translateUi('undo_a8283ade')}
                  disabled={!canUndo}
                  onClick={() => void undo()}
                />
              }
            >
              <Undo2 className="size-4" />
            </TooltipTrigger>
            <TooltipContent>
              {translateUi('undo_a8283ade')}{' '}
              <span className="ml-1 text-muted-foreground">{key.undo}</span>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label={translateUi('redo_74273989')}
                  disabled={!canRedo}
                  onClick={() => void redo()}
                />
              }
            >
              <Redo2 className="size-4" />
            </TooltipTrigger>
            <TooltipContent>
              {translateUi('redo_74273989')}{' '}
              <span className="ml-1 text-muted-foreground">{key.redo}</span>
            </TooltipContent>
          </Tooltip>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1 text-xs"
                aria-label={translateUi('format_2f343666')}
              />
            }
          >
            {formatLabel} <ChevronDown className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {Object.values(PLATFORM_EXPORT_PRESETS).map((preset) => (
              <DropdownMenuItem key={preset.id} onClick={() => void setFormat(preset.id)}>
                {registryText(preset.label)}
                <span className="ml-auto pl-3 text-2xs text-muted-foreground">
                  {preset.width}×{preset.height}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <VariantSwitcher
          studio={studio}
          origin={origin}
          reloadKey={variantsRead}
          onRedraft={redraft}
        />
        <div className="ml-auto flex items-center gap-2">
          {draftRunning ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1.5 text-xs"
              data-testid="draft-running"
              onClick={() => setBriefOpen(true)}
            >
              <Spinner className="size-3.5" /> {translateUi('drafting_bafe3bfa')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1 text-xs"
            onClick={() => openBrief()}
          >
            <Sparkles className="size-3.5" /> {translateUi('first_cut_e5063f71')}
          </Button>
          {productionAvailable ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 text-xs"
              onClick={onOpenProduction}
            >
              <Clapperboard className="size-3.5" /> {translateUi('production_13a7c655')}
            </Button>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 text-xs"
                  aria-label={translateUi('command_palette_0347f794')}
                  onClick={() => setPaletteOpen(true)}
                />
              }
            >
              <CommandIcon className="size-3.5" /> K
            </TooltipTrigger>
            <TooltipContent>
              {translateUi('every_action_ad22c1fa')}{' '}
              <span className="ml-1 text-muted-foreground">{key.palette}</span>
            </TooltipContent>
          </Tooltip>
          {selection.length > 0 &&
            selection.length <= 32 &&
            selection.every((id) => {
              const ref = findClip(project, id);
              return (
                ref &&
                !ref.track.locked &&
                !ref.clip.locked &&
                ref.clip.kind !== 'nested_sequence' &&
                ref.clip.kind !== 'effect' &&
                (ref.clip.kind !== 'caption' || project.exportSettings.captionMode === 'burn_in')
              );
            }) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onEdit((current) => precomposeClipsOperation(current, { clipIds: selection }))
                }
              >
                {translateUi('precompose_e338d3be')}
              </Button>
            )}
          <ReducedPreviewNotice />
          {blockers.length > 0 ? (
            <span
              className="max-w-56 truncate text-2xs text-muted-foreground"
              data-testid="render-blocker"
              title={blockers.join(' ')}
            >
              {blockers[0]}
            </span>
          ) : null}
          <Button
            size="sm"
            className="h-8 gap-1.5"
            disabled={!canExport}
            onClick={() => setExportOpen(true)}
          >
            <ArrowDownToLine className="size-3.5" /> {translateUi('export_36648955')}
          </Button>
        </div>
      </header>

      <ResizablePanelGroup orientation="vertical" className="min-h-0 flex-1">
        <ResizablePanel id="studio-top" defaultSize="62%" minSize="30%">
          <ResizablePanelGroup orientation="horizontal">
            <ResizablePanel id="studio-left" defaultSize="22%" minSize="14%" className="min-w-0">
              <Tabs
                value={leftTab}
                onValueChange={(value) => setLeftTab(String(value))}
                className="flex h-full min-h-0 flex-col"
              >
                <TabsList className="mx-2 mt-2 w-auto shrink-0 justify-start overflow-x-auto">
                  <TabsTrigger value="media">{translateUi('media_d357175c')}</TabsTrigger>
                  <TabsTrigger value="text">{translateUi('text_71988c4d')}</TabsTrigger>
                  <TabsTrigger value="multicam">{translateUi('cameraTab')}</TabsTrigger>
                  <TabsTrigger value="mix">{translateUi('mixerTab')}</TabsTrigger>
                  <TabsTrigger value="graph">
                    {origin === 'canvas'
                      ? translateUi('canvas_3824a9f4')
                      : translateUi('graph_32ab018f')}
                  </TabsTrigger>
                  <TabsTrigger value="generate">{translateUi('generate_49e49bb4')}</TabsTrigger>
                </TabsList>
                {/* Kept mounted: a recording in progress lives here and survives a tab switch. */}
                <TabsContent value="media" keepMounted className="min-h-0 flex-1">
                  <Media
                    brandId={brandId}
                    assets={sources}
                    previewUrlFor={previewForAsset}
                    importing={importing}
                    onImportFiles={onImportFiles}
                    onAddAsset={onAddAsset}
                  />
                </TabsContent>
                <TabsContent value="text" className="min-h-0 flex-1">
                  <TextShelf
                    aspect={project.canvas.width / project.canvas.height}
                    onPlace={onPlaceTemplate}
                  />
                </TabsContent>
                <TabsContent value="multicam" className="min-h-0 flex-1 overflow-y-auto">
                  <MulticamPanel project={project} urls={urls} store={store} onEdit={onEdit} />
                </TabsContent>
                <TabsContent value="mix" className="min-h-0 flex-1 overflow-y-auto">
                  <AudioMixer project={project} store={store} onEdit={onEdit} />
                </TabsContent>
                <TabsContent value="graph" className="min-h-0 flex-1 overflow-y-auto">
                  <GraphPanel studio={studio} />
                </TabsContent>
                <TabsContent value="generate" className="min-h-0 flex-1 overflow-y-auto">
                  <GeneratePanel studio={studio} />
                </TabsContent>
              </Tabs>
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel id="studio-stage" defaultSize="52%" minSize="30%" className="min-w-0">
              <EditStage
                project={project}
                urls={urls}
                store={store}
                selectedClipId={selectedId}
                onEdit={onEdit}
              />
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel id="studio-right" defaultSize="26%" minSize="16%" className="min-w-0">
              {inPane ? (
                <div className="h-full min-h-0 p-2">{inspector}</div>
              ) : (
                <Tabs
                  value={rightTab}
                  onValueChange={(value) => setRightTab(String(value))}
                  className="flex h-full min-h-0 flex-col"
                >
                  <TabsList className="mx-2 mt-2 shrink-0">
                    <TabsTrigger value="inspector">{translateUi('inspector_da188e3b')}</TabsTrigger>
                    <TabsTrigger value="agent">{translateUi('agent_11b39c93')}</TabsTrigger>
                  </TabsList>
                  <TabsContent value="inspector" className="min-h-0 flex-1 p-2">
                    {inspector}
                  </TabsContent>
                  <TabsContent value="agent" className="min-h-0 flex-1">
                    <Suspense fallback={<Spinner className="size-4" />}>
                      <AgentPanel studio={studio} onRunningChange={onAgentRunning} />
                    </Suspense>
                  </TabsContent>
                </Tabs>
              )}
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel id="studio-timeline" defaultSize="38%" minSize="20%">
          <EditTimeline
            project={project}
            mode={mode}
            onModeChange={setMode}
            store={store}
            selection={selection}
            onSelectionChange={setSelection}
            previewUrlFor={previewUrlFor}
            sourceDurationFor={sourceDurationFor}
            onEdit={onEdit}
            onDrop={onDrop}
            clipActions={clipActions}
            onShortcut={onShortcut}
            onAddTrack={onAddTrack}
            onTrackState={onTrackState}
            onRemoveTrack={onRemoveTrack}
            onDetectBeats={onDetectBeats}
            onAddMarker={onAddMarker}
            onTransition={addTransition}
            toolbarExtra={toolbarExtra}
          />
        </ResizablePanel>
      </ResizablePanelGroup>

      <ExportDialog
        studio={studio}
        onUseOutput={onUseOutput}
        open={exportOpen}
        onOpenChange={setExportOpen}
      />
      <BriefDialog
        studio={studio}
        open={briefOpen}
        onOpenChange={setBriefOpen}
        sources={sources}
        seed={briefSeed}
        origin={origin}
        onDrafted={onDrafted}
        onRunningChange={setDraftRunning}
      />
      <Palette open={paletteOpen} onOpenChange={setPaletteOpen} groups={paletteGroups} />
    </div>
  );
}
