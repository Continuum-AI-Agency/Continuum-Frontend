// Creative projects in Live (owner decisions 2026-12-28): every creative project is a Live tab with
// its own Canvas room, and the creative card (option A, "ficha") approves it in two steps.
//
// Wiring left for LiveChat (owned by the organic Jaina lane until it lands; do it there, not here):
//   1. When Jaina asks which tab a creative goes in, render <ProjectTabPicker brandId suggestedName>
//      and listen for `live:project-selected` (subscribeCreative). Keep the picked project as the
//      chat's selected project tab and send `context.canvasRoom = canvasRoomOf(project)` with every
//      Jaina turn (the organic branch's jaina-turn contract); the facade binds the conversation to
//      that room each turn, so switching tabs re-points the conversation without breaking it.
//   2. For each `ui.creative_proposal` frame Jaina streams (streaming/organic.ts, organic branch),
//      render <LiveCreativeCard brandId canvasId={selected project} sessionId={frame.sessionId}>.
//      The frame is a pointer, not the proposal: the card reads the workspace again before it
//      shows a price or an approve button (the revision may have moved since the frame).
//   3. On `live:creative-adjust`, focus the composer with the project named, so the next message
//      revises that proposal.
//
// The ficha pane (pane/): a project tab's body is CreativeProjectPane in place of its module board
// (LiveShell → LiveProjectTabBody), a live view of the same proposal the card reads, read again
// after every decision a card sends. Nothing is stored as a module.
//
// Free sketches (option B): the card takes `previews` and
// notes them as c4-b-boceto does; the pane draws each variation's sketch with CreativeSketchTile,
// else a grey "Foto provisional" tile. The project read does not carry them yet
// (CreativePreviewsHook in ficha.ts).
//
// Campaign ads: "Subir a la campaña" files a plan in Ejecutar that creates every ad paused;
// CampaignPlan shows each ad's state and asks before "Activar". lib/live/projectCampaign.ts holds
// the rule for what may be said about them.

export { CreativeSketchTile } from './CreativeSketchTile';
export { CreativeCardView, LiveCreativeCard } from './LiveCreativeCard';
export { ProjectTabPicker, ProjectTabPickerView } from './ProjectTabPicker';
export { CreativeProjectPane, CreativeProjectPaneView } from './pane/CreativeProjectPane';
export { LiveProjectTabBody } from './pane/LiveProjectTabBody';
export {
  announceProjectSelected,
  canvasHrefOf,
  canvasRoomOf,
  LIVE_CREATIVE_ADJUST_EVENT,
  LIVE_PROJECT_SELECTED_EVENT,
  openCreativeAdjust,
  subscribeCreative,
} from './events';
export {
  type CreativePreviewsHook,
  creativeActionsOf,
  creativeFichaOf,
  FICHA_GAPS,
  sketchesOf,
} from './ficha';
