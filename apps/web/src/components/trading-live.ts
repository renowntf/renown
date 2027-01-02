/**
 * Trading is switched off until staff try it. The API has the routes, behind
 * RENOWN_TRADING, and answers 404 on each while that is off, and to everybody
 * but staff while it is "staff".
 * While this is false the site never asks /api/renown/trades and every way to
 * trading stays hidden, the control room's Trades page too. Switch the API on
 * first, then this: docs/internal/trading.mdx has the steps.
 */
export const TRADING_LIVE: boolean = false;
