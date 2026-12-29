// Continuum Live — the realtime topic.
//
// `public.live_modules` and `public.live_canvases` broadcast every insert/update/delete on ONE
// private topic per brand, `live:<brandId>` (trigger `public.live_broadcast_row`, migration
// 20261202190000_live_core.sql). The payload is the row trigger shape `{operation, record,
// old_record}`; `record._table` says which table the row came from, and `record` carries the
// row's snake_case columns. Join is authorised by `public.realtime_row_topic_allowed` (brand
// membership). Subscribe with the Frontend's `subscribeToRowBroadcasts({ topic })`.

export const LIVE_REALTIME_TOPIC_PREFIX = 'live';

export const LIVE_REALTIME_TABLES = {
  modules: 'live_modules',
  canvases: 'live_canvases',
  /** V2 (20261204000000): marked events, drawn on the charts as they land. */
  events: 'live_events',
  /** V2 (20261204000400): a call's extraction, shown when it lands. */
  calls: 'live_calls',
  /** "Live escucha la llamada" (20261228230000): a call's grey cards, approved by the first tap. */
  callCards: 'live_call_cards',
  /** The call itself: who shares, whether it still runs (a watching phone learns it ended). */
  callStreams: 'live_call_streams',
  /** The boards kept for the next call. */
  callBoards: 'live_call_boards',
} as const;
export type LiveRealtimeTable = (typeof LIVE_REALTIME_TABLES)[keyof typeof LIVE_REALTIME_TABLES];

/** The key on each broadcast record naming its table. */
export const LIVE_REALTIME_TABLE_KEY = '_table';

export function liveTopicOf(brandId: string): string {
  return `${LIVE_REALTIME_TOPIC_PREFIX}:${brandId}`;
}

/** Set on a broadcast record that exceeded the realtime payload cap and went out without its
 *  large fields (the envelope): the subscriber refetches that row instead of parsing it. */
export const LIVE_REALTIME_TRUNCATED_KEY = '_truncated';
