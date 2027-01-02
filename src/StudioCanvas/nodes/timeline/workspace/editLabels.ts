// What an edit is called on screen: the busy line under the project title, the "… failed"
// toast and the undo/redo status.
//
// The edit builders (timelineEdits, the inspector, keyframeEdits, the editor ops) name each
// edit in English, and that name is the English copy. Every other language reads it through
// this table, so the dozens of builders stay pure and a new builder that is not listed here
// shows the generic "Edit" instead of leaking its English name.

import { TEXT_TEMPLATES, type TextTemplateId } from '@continuum/contracts';
import type { useTranslations } from 'next-intl';
import { translateStudioMetadata } from '../../../utils/studioPresentation';

type StudioText = ReturnType<typeof useTranslations<'studio'>>;
type StudioKey = Parameters<StudioText>[0];

const FIXED: Readonly<Record<string, StudioKey>> = {
  Canvas: 'canvas_3824a9f4',
  Delete: 'delete_e2d0a549',
  Duplicate: 'duplicate_02cdaabf',
  Paste: 'timelineEditPaste',
  Collage: 'collage_78842cd4',
  'Auto-captions': 'auto_captions_90ab215c',
  'Cut pauses': 'cut_pauses_ded96bea',
  'Detect beats': 'detect_beats_a8d9bcb5',
  'Quick cuts': 'quick_cuts_86dbac6a',
  'Add marker': 'timelineEditAddMarker',
  'Add transition': 'timelineEditAddTransition',
  'Edit transition': 'timelineEditEditTransition',
  'Delete transition': 'delete_transition_cdce4e21',
  'Delete keyframe': 'delete_keyframe_3148a354',
  'Change easing': 'change_easing_e91ae9d1',
  'Edit clip': 'edit_clip_65ce10df',
  'Edit clip audio': 'timelineEditClipAudio',
  'Move clip': 'timelineEditMoveClip',
  'Trim clip': 'timelineEditTrimClip',
  'Split clip': 'timelineEditSplitClip',
  'Crop clip': 'timelineEditCropClip',
  'Transform clip': 'timelineEditTransformClip',
  'Mute clip': 'timelineEditMuteClip',
  'Unmute clip': 'timelineEditUnmuteClip',
  'Toggle clip audio': 'timelineEditToggleClipAudio',
  'Trim start to playhead': 'trim_start_to_playhead_cde78870',
  'Trim end to playhead': 'trim_end_to_playhead_8cd297c2',
  'Fade in': 'fade_in_2fd5d206',
  'Fade out': 'fade_out_2193021e',
  'Change speed': 'timelineEditChangeSpeed',
  'Change volume': 'timelineEditChangeVolume',
  'Set duration': 'timelineEditSetDuration',
  'Edit text': 'timelineEditEditText',
  'Style text': 'timelineEditStyleText',
  'Move text': 'timelineEditMoveText',
  'Change font': 'timelineEditChangeFont',
  'Move composition': 'timelineEditMoveComposition',
  'Transform composition': 'timelineEditTransformComposition',
  'Change composition speed': 'timelineEditChangeCompositionSpeed',
  'Change composition opacity': 'timelineEditChangeCompositionOpacity',
  'Toggle composition audio': 'timelineEditToggleCompositionAudio',
};

/** The editor ops this page runs; their busy and undo names are the op names. */
const OPS = new Set([
  'add_clip',
  'add_text',
  'add_transition',
  'animate_clip',
  'apply_effect',
  'beat_cut',
  'collage',
  'cut_silence',
  'draft_cut',
  'export',
  'get_beats',
  'get_pool',
  'list_workflows',
  'save_workflow',
  'set_captions',
  'set_format',
  'undo',
]);

/** A placed text template names itself by its English label ("Add Lower third"). */
const TEMPLATE_BY_LABEL = new Map<string, TextTemplateId>(
  (Object.keys(TEXT_TEMPLATES) as TextTemplateId[]).map((id) => [TEXT_TEMPLATES[id].label, id]),
);

const KEYFRAME_CHANNELS = new Set(['position', 'scale', 'rotation', 'opacity', 'volume']);

const channel = (name: string, t: StudioText): string | null =>
  KEYFRAME_CHANNELS.has(name) ? t('timelineKeyframeChannel', { channel: name }) : null;

/** Localizes an edit's English name; English readers get it as written. */
export function timelineEditLabel(label: string, t: StudioText, locale: string): string {
  if (locale === 'en' || locale.startsWith('en-')) return label;
  return localized(label.trim(), t) ?? t('edit_464c4ffd');
}

function localized(label: string, t: StudioText): string | null {
  const fixed = FIXED[label];
  if (fixed) return t(fixed);

  const op = label.replaceAll(' ', '_');
  if (OPS.has(op)) return t('timelineOpLabel', { op });

  let match = /^(Undo|Redo) (.+)$/.exec(label);
  if (match) {
    const edit = localized(match[2], t) ?? t('edit_464c4ffd');
    return match[1] === 'Undo' ? t('timelineEditUndo', { edit }) : t('timelineEditRedo', { edit });
  }

  match = /^(Move|Split) (\d+) clips$/.exec(label);
  if (match) {
    const count = Number(match[2]);
    return match[1] === 'Move'
      ? t('timelineEditMoveClips', { count })
      : t('timelineEditSplitClips', { count });
  }

  match = /^(Ripple delete|Delete) (?:clip|(\d+) clips)$/.exec(label);
  if (match) {
    return t('timelineEditDeleteClips', {
      ripple: match[1] === 'Ripple delete' ? 'yes' : 'no',
      count: match[2] ? Number(match[2]) : 1,
    });
  }

  match = /^Add (.+) track$/.exec(label);
  if (match) return t('timelineEditAddTrack', { kind: match[1] });

  match = /^(Add|Move) (\S+) keyframe$/.exec(label);
  const keyframeChannel = match ? channel(match[2], t) : null;
  if (match && keyframeChannel) {
    return match[1] === 'Add'
      ? t('add_value0_keyframe_51cf9810', { value0: keyframeChannel })
      : t('timelineEditMoveKeyframe', { channel: keyframeChannel });
  }

  match = /^Set (\S+)$/.exec(label);
  const setChannel = match ? channel(match[1], t) : null;
  if (setChannel) return t('timelineEditSetChannel', { channel: setChannel });

  match = /^Format: (.+)$/.exec(label);
  if (match) return t('timelineEditFormat', { preset: translateStudioMetadata(match[1], t) });

  match = /^Update (.+)$/.exec(label);
  if (match) return t('timelineEditUpdateTrack', { name: match[1] });

  match = /^Delete (.+)$/.exec(label);
  if (match) return t('timelineEditDeleteTrack', { name: match[1] });

  match = /^Add (.+)$/.exec(label);
  if (match) {
    const template = TEMPLATE_BY_LABEL.get(match[1]);
    const name = template
      ? t('textTemplateLabel', { template })
      : translateStudioMetadata(match[1], t);
    return t('timelineEditAdd', { name });
  }

  const registry = translateStudioMetadata(label, t);
  return registry === label ? null : registry;
}
