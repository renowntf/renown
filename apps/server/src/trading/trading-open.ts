// Whether trading is on (RENOWN_TRADING). The routes read the switch and tell
// it here, so the bar wallet knows without loading the server's environment:
// while trading is off, nothing that an open trade holds keeps a merc from
// spending their bars.

let open = false;

export function setTradingOpen(on: boolean): void {
	open = on;
}

export function tradingOpen(): boolean {
	return open;
}
