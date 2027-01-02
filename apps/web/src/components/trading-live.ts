/**
 * Whether the site asks for trading at all. Who gets it is up to the API:
 * behind RENOWN_TRADING it answers 404 on each trade route while that is off,
 * and to everybody but staff while it is "staff".
 * While this is false the site never asks /api/renown/trades and every way to
 * trading stays hidden, the control room's Trades page too. Switch the API on
 * first, then this: docs/internal/trading.mdx has the steps.
 */
export const TRADING_LIVE: boolean = true;
