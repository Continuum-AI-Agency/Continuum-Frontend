// Continuum Live V3 — the trend radar (lane trends, F35): the header's Trends button and its radar
// (what is growing, with "hazme un creativo de esto" on every row). The button shows the credit cost
// first and files one proposed Action in the inbox; nothing is drafted or published from here.
//
//   <TrendsButton brandId />   the header button that opens the sheet (mount beside CompetitionButton)
//   <TrendsRadar brandId />    the radar itself, where a surface wants it inline
export { trendsApi, trendsQueryKeys, useRequestCreative, useTrendsRadar } from './api';
export { TrendsButton, TrendsSheet } from './TrendsButton';
export { CreativeDialog, TrendsRadar, TrendsRadarView } from './TrendsRadar';
