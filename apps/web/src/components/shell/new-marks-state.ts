// The bookkeeping behind the "!" on single things (new-marks.ts), with no
// browser in it so it can be tested. Each source of things (a scope: the
// backpack, a chapter of the Collector's Book, the contract drawer, the
// store's shelves) tells what it holds now. The first time a scope tells, on
// a new device or for a new player, that is the baseline: nothing is new, so
// an old account does not light up from end to end. After that, an id the
// scope did not hold before is new until the player looks at it. A thing
// gone from its scope stops being new.

export interface NewState {
	/** Things that came since, not looked at yet. */
	fresh: readonly string[];
	/** What each scope held when it last told, by scope. */
	known: Readonly<Record<string, readonly string[]>>;
}

export const EMPTY_NEW: NewState = { fresh: [], known: {} };

function sameList(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** The scope `scope` holds `ids` now. Returns the same state when nothing
 * changed, so a caller can skip saving. */
export function publishScope(
	state: NewState,
	scope: string,
	ids: readonly string[]
): NewState {
	const now = [...new Set(ids)].sort();
	const before = state.known[scope];
	if (before === undefined) {
		return { ...state, known: { ...state.known, [scope]: now } };
	}
	// A source that suddenly holds nothing after holding things is more
	// likely a short answer than a player who lost it all: keep what it
	// held, so it does not come back as new.
	if (now.length === 0 && before.length > 0) {
		return state;
	}
	if (sameList(before, now)) {
		return state;
	}
	const had = new Set(before);
	const holds = new Set(now);
	// The same thing can stand in two places (a token in the backpack and in
	// the Book): only a thing no scope knew is new.
	const elsewhere = new Set<string>();
	for (const [other, list] of Object.entries(state.known)) {
		if (other !== scope) {
			for (const id of list) {
				elsewhere.add(id);
			}
		}
	}
	const fresh = new Set(state.fresh);
	for (const id of now) {
		if (!(had.has(id) || elsewhere.has(id))) {
			fresh.add(id);
		}
	}
	for (const id of before) {
		if (!(holds.has(id) || elsewhere.has(id))) {
			fresh.delete(id);
		}
	}
	return {
		fresh: [...fresh].sort(),
		known: { ...state.known, [scope]: now },
	};
}

/** The player looked at these things: they are no longer new. */
export function seeThings(state: NewState, ids: readonly string[]): NewState {
	const drop = new Set(ids);
	if (!state.fresh.some((id) => drop.has(id))) {
		return state;
	}
	return { ...state, fresh: state.fresh.filter((id) => !drop.has(id)) };
}

/** True when any scope in `scopes` holds a thing that is new. */
export function scopesHoldNew(
	fresh: ReadonlySet<string>,
	known: Readonly<Record<string, ReadonlySet<string>>>,
	scopes: readonly string[]
): boolean {
	if (fresh.size === 0) {
		return false;
	}
	for (const id of fresh) {
		if (scopes.some((scope) => known[scope]?.has(id))) {
			return true;
		}
	}
	return false;
}

/** The new things among `ids`. */
export function newAmong(
	fresh: ReadonlySet<string>,
	ids: Iterable<string>
): string[] {
	const found: string[] = [];
	if (fresh.size === 0) {
		return found;
	}
	for (const id of ids) {
		if (fresh.has(id)) {
			found.push(id);
		}
	}
	return found;
}

/** Reads a saved state, or the empty one for anything unreadable. */
export function parseNewState(raw: string | null): NewState {
	if (!raw) {
		return EMPTY_NEW;
	}
	try {
		const value: unknown = JSON.parse(raw);
		if (typeof value !== "object" || value === null) {
			return EMPTY_NEW;
		}
		const { fresh, known } = value as Record<string, unknown>;
		const strings = (list: unknown): string[] =>
			Array.isArray(list)
				? list.filter((id): id is string => typeof id === "string")
				: [];
		const scopes: Record<string, readonly string[]> = {};
		if (typeof known === "object" && known !== null) {
			for (const [scope, list] of Object.entries(known)) {
				if (Array.isArray(list)) {
					scopes[scope] = strings(list);
				}
			}
		}
		return { fresh: strings(fresh), known: scopes };
	} catch {
		return EMPTY_NEW;
	}
}
