// Whether trading is on (RENOWN_TRADING). The routes read the switch and tell
// it here, so the bar wallet knows without loading the server's environment:
// while trading is off, nothing that an open trade holds keeps a merc from
// spending their bars.

let open = false;
let staffOnly = false;

/** `forStaff` while only staff try it out: then nobody else can be traded
 * with either (rules-store.ts). */
export function setTradingOpen(on: boolean, forStaff = false): void {
	open = on;
	staffOnly = on && forStaff;
}

export function tradingOpen(): boolean {
	return open;
}

export function tradingForStaff(): boolean {
	return staffOnly;
}
