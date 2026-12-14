import { type FriendSummary, readSummaries } from "./steam-friends";

// The Steam pictures of the mercs in a live match, for their markers on the
// radar and their rows on the board. Steam is asked in the background and
// never holds up the board: an answer has the pictures known so far, and the
// next one (a few seconds later) has the rest. Nothing is stored; the
// pictures stay in memory, as the friends list's do (steam-friends.ts).

/** A known picture is read again after this long. */
const FRESH_MS = 600_000;
/** A merc Steam showed no picture for is asked about again after this long. */
const RETRY_MS = 30_000;
/** Above this many remembered mercs the older half is dropped. */
const MEMORY = 2000;

type Reader = (
	steamIds: readonly string[],
	now: number
) => Promise<ReadonlyMap<string, Pick<FriendSummary, "image">>>;

const known = new Map<string, { askedAt: number; url: string | null }>();
let pending: Promise<void> = Promise.resolve();

function isDue(
	entry: { askedAt: number; url: string | null } | undefined,
	now: number
): boolean {
	if (!entry) {
		return true;
	}
	// A clock that was set back must not keep an old answer for ever.
	const age = now - entry.askedAt;
	return age < 0 || age >= (entry.url ? FRESH_MS : RETRY_MS);
}

function forget(): void {
	if (known.size < MEMORY) {
		return;
	}
	// Maps keep the order of insertion, so the first half is the older half.
	let drop = known.size / 2;
	for (const key of known.keys()) {
		if (drop <= 0) {
			break;
		}
		drop -= 1;
		known.delete(key);
	}
}

/**
 * The pictures known now, by Steam ID. Mercs without one are asked about in
 * the background, so a later call has them.
 */
export function liveAvatars(
	steamIds: readonly string[],
	now: number,
	read: Reader = readSummaries
): ReadonlyMap<string, string> {
	const found = new Map<string, string>();
	const due: string[] = [];
	for (const steamId of steamIds) {
		const entry = known.get(steamId);
		if (entry?.url) {
			found.set(steamId, entry.url);
		}
		if (isDue(entry, now)) {
			due.push(steamId);
		}
	}
	if (due.length > 0) {
		forget();
		for (const steamId of due) {
			known.set(steamId, {
				askedAt: now,
				url: known.get(steamId)?.url ?? null,
			});
		}
		pending = read(due, now)
			.then((summaries) => {
				for (const steamId of due) {
					const image = summaries.get(steamId)?.image;
					const entry = known.get(steamId);
					if (image && entry) {
						entry.url = image;
					}
				}
			})
			.catch(() => undefined);
	}
	return found;
}

/** Tests: resolves when the last background read is done. */
export function liveAvatarsSettled(): Promise<void> {
	return pending;
}

/** Tests: forgets every picture. */
export function forgetLiveAvatars(): void {
	known.clear();
}
