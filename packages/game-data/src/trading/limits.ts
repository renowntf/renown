// The limits of a trade: sizes, text lengths and how long things wait.

/** An open offer lapses after this many days, as Steam's do. */
export const TRADE_OFFER_DAYS = 14;
/** Different items on one side of a trade. */
export const TRADE_MAX_STACKS = 16;
export const TRADE_MESSAGE_MAX = 140;
export const TRADE_CHAT_MAX = 200;
/** After the other side changes, Ready stays locked this long, so nobody can
 * swap an item in the instant before you agree. */
export const TRADE_READY_LOCK_MS = 3000;
/** A live invite nobody answers. */
export const LIVE_TRADE_INVITE_SECONDS = 90;
/** A live trade nobody touches. */
export const LIVE_TRADE_IDLE_MINUTES = 10;
/** Mercs one merc can block. */
export const TRADE_BLOCKS_MAX = 200;
/** The longest note on a report of a trade. */
export const TRADE_REPORT_NOTE_MAX = 200;
