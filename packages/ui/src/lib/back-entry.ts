// Back and Forward for what the address does not hold. Every history entry
// gets a key of its own (history.state.rnKey). What a page wants back when a
// visitor returns to that entry (a filter, a tab, search text, how far down
// it was) is kept in sessionStorage under that key, so it survives the page
// being left and even reloaded. A phone drawer adds an entry of its own with
// the same key (drawer-stack.ts).

const KEY = "rnKey";
const PREFIX = "rn-back:";

export type HistoryLike = Pick<History, "pushState" | "replaceState" | "state">;
export type StoreLike = Pick<Storage, "getItem" | "setItem">;

type EntryState = Record<string, unknown> & {
	rnDrawers?: string[];
	rnKey?: string;
};

function stateOf(history: HistoryLike): EntryState {
	const state: unknown = history.state;
	return state && typeof state === "object" ? (state as EntryState) : {};
}

function newKey(): string {
	return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The key of the entry on show, given one first if it has none. The rest of
 * the entry's state (the router's own) is kept as it is. */
export function entryKey(history: HistoryLike = window.history): string {
	const state = stateOf(history);
	const key = state[KEY];
	if (typeof key === "string" && key) {
		return key;
	}
	const made = newKey();
	history.replaceState({ ...state, [KEY]: made }, "");
	return made;
}

/** What `name` was on this entry, if anything was kept. */
export function readBack<T>(
	name: string,
	store: StoreLike = window.sessionStorage,
	history: HistoryLike = window.history
): T | undefined {
	try {
		const raw = store.getItem(`${PREFIX}${entryKey(history)}:${name}`);
		return raw === null ? undefined : (JSON.parse(raw) as T);
	} catch {
		// Blocked storage or a value from an older build: nothing kept.
	}
}

/** Keeps `value` as `name` on this entry. A full or blocked store only means
 * Back forgets it. */
export function writeBack(
	name: string,
	value: unknown,
	store: StoreLike = window.sessionStorage,
	history: HistoryLike = window.history
): void {
	try {
		store.setItem(
			`${PREFIX}${entryKey(history)}:${name}`,
			JSON.stringify(value)
		);
	} catch {
		// Nothing to do: the page still works, Back just starts fresh.
	}
}

/** What an entry holds besides the router's own state, for a replaceState
 * that changes the address in place: without it the entry loses its key and
 * the drawers open on it. */
export function entryMarks(
	history: HistoryLike = window.history
): Record<string, unknown> {
	const { rnDrawers, rnKey } = stateOf(history);
	return {
		...(rnDrawers ? { rnDrawers } : {}),
		...(rnKey ? { rnKey } : {}),
	};
}
