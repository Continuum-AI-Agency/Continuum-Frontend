// Continuum Live V3 — board (lane B): the campaign goal as a board (F22).
//
//   <CampaignBoard module />  the body of the `campaign-board` module (LIVE_BOARD_TYPE): the goal's
//                             stages as columns, a card per document and open request, and the two
//                             moves that change something filed as proposals in the inbox. Mount it
//                             where the module's body is drawn (LiveModuleFrame) for that type;
//                             every other module keeps ArchetypeBody.
export { boardApi, refusalCodeOf, useProposeBoardMove } from './api';
export { CampaignBoard, type CampaignBoardProps } from './CampaignBoard';
export { LIVE_BOARD_TYPE } from './contracts';
