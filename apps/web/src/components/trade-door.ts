// The way from an invite's card to the counter: Accept can be pressed on any
// page, and the trading post opens the live trade once it is on screen.

let asked: string | null = null;
const watchers = new Set<() => void>();

function set(tradeId: string | null) {
	asked = tradeId;
	for (const watcher of watchers) {
		watcher();
	}
}

/** The merc accepts the invite to this live trade. */
export function askForCounter(tradeId: string) {
	set(tradeId);
}

/** The live trade the merc wants to go to, until the trading post took it. */
export function counterAsked(): string | null {
	return asked;
}

/** The trading post opens it: a later visit does not open it again. */
export function takeCounter() {
	set(null);
}

export function watchCounter(watcher: () => void) {
	watchers.add(watcher);
	return () => {
		watchers.delete(watcher);
	};
}
