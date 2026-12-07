// Continuum Live V2 — the competition (lane K, F27): the header's Competition button and its wall
// (the competitors' running ads by days active beside the brand's own, with filters and a banner
// for new launches). The angle map (F26) is a `bubble_map` module drawn by the archetype registry.
export { competitionApi, competitionQueryKeys, useCompetitionWall, useRecordLaunches } from './api';
export { CompetitionButton, CompetitionSheet } from './CompetitionButton';
export {
  CompetitionWall,
  CompetitionWallView,
  CompetitorAdCard,
  NewLaunchesBanner,
  OwnAdCard,
  TRACK_COMPETITOR_HREF,
} from './CompetitionWall';
