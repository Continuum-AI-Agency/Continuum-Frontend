// Creative projects in Live (owner decisions 2026-12-28): every creative project is a Live tab with
// its own Canvas room, and the creative card (option A, "ficha") approves it in two steps.
//
// In the chat (composer/): each `ui.creative_proposal` frame Jaina streams points at a proposal, and
// CreativeCardSlot draws it with LiveCreativeCard on the project tab whose room it names. The card
// reads the workspace before it shows a price or an approve button, because the revision may have
// moved since the frame. useChatProject keeps the conversation's project (a tab opened, or picked in
// ProjectTabPicker), whose room goes with every turn (canvasRoomOf), and hears "Ajustar".
//
// The ficha pane (pane/): a project tab's body is CreativeProjectPane in place of its module board
// (LiveShell → LiveProjectTabBody), a live view of the same proposal the card reads, read again
// after every decision a card sends. Nothing is stored as a module.
//
// Free sketches (option B) come with the proposal's read (`previews`) and are read again while they
// are being drawn: the card notes them as c4-b-boceto does, and the pane draws each variation's with
// CreativeSketchTile, else a grey "Foto provisional" tile.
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
  creativeActionsOf,
  creativeFichaOf,
  FICHA_GAPS,
  sketchesOf,
} from './ficha';
