// Whether the wallets may be written: the bars migration (bars-migration.ts)
// must have moved every wallet and ledger entry first, or a credit can be
// paid twice (its ledger entry not moved yet) and a balance can read 0.
//
// The server holds the wallets from its first line (index.ts) and releases
// them only when a migration run keeps the wallet totals
// (bars-migration-start.ts), which tries again in the background until one
// does. While they are held:
//   - a bar credit is kept in renown_bar_deferred (bar-deferred.ts) and paid
//     once they are released, never marked applied in the ledger;
//   - a buy, an equip or a season pass claim answers 503;
//   - a robot head bank waits (the game server sends the sack again);
//   - reads answer, but grant, settle or write nothing.
// Tools and tests that never start the server are not held.

let ready = true;

/** What a wallet write answers while the wallets are held. */
export const BARS_NOT_READY =
	"The Australium bar wallets are being moved. Try again in a few minutes.";

/** Headers of that answer: the client may try again after a minute. */
export const BARS_RETRY_AFTER = { "Retry-After": "60" } as const;

/** Thrown by a wallet write while the wallets are held. */
export class BarsNotReadyError extends Error {
	constructor() {
		super(BARS_NOT_READY);
		this.name = "BarsNotReadyError";
	}
}

/** True once the migration passed (or in a process that never held). */
export function barsReady(): boolean {
	return ready;
}

/** Holds every wallet write until releaseBars. */
export function holdBars(): void {
	ready = false;
}

/** Opens the wallets again. */
export function releaseBars(): void {
	ready = true;
}

/** Throws BarsNotReadyError while the wallets are held. */
export function assertBarsReady(): void {
	if (!ready) {
		throw new BarsNotReadyError();
	}
}
