/**
 * Trading is switched off until its security review is done. The API has the
 * routes, behind RENOWN_TRADING, and answers 404 on each while that is off.
 * While this is false the site never asks /api/renown/trades and every way to
 * trading stays hidden, the control room's Trades page too. Switch the API on
 * first, then this.
 */
export const TRADING_LIVE: boolean = false;
