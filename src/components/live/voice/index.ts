// Continuum Live — voice (stage 6 §4): push-to-talk for the chat box and the spoken brief, both on
// the brand's own ElevenLabs key. `useSpokenFigure` tells BriefHeadline which figure is being read.
export { BriefListenButton, type BriefListenButtonProps } from './BriefListenButton';
export { PushToTalkButton, type PushToTalkButtonProps } from './PushToTalkButton';
export { setSpokenFigure, spokenFigure, useSpokenFigure } from './spokenFigure';
export { clockOf, usePushToTalk } from './usePushToTalk';
