// Back and Forward for what the address does not hold. Every history entry
// gets a key of its own (history.state.rnKey). What a page wants back when a
// visitor returns to that entry (a filter, a tab, search text, how far down
// it was) is kept in sessionStorage under that key, so it survives the page
// being left and even reloaded. A phone drawer adds an entry of its own (same
// address, same key, its id in history.state.rnDrawers), so Back closes the
// drawer instead of leaving the page.

const KEY = "rnKey";
const DRAWERS = "rnDrawers";
const PREFIX = "rn-back:";

export type HistoryLike = Pick<
	History,
	"back" | "pushState" | "replaceState" | "state"
>;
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

/** The drawers open on an entry, the top one last. */
export function drawersIn(state: unknown): string[] {
	if (!(state && typeof state === "object")) {
		return [];
	}
	const list = (state as EntryState)[DRAWERS];
	return Array.isArray(list)
		? list.filter((id): id is string => typeof id === "string")
		: [];
}

/** A drawer opened: an entry of its own over the page's, at the same
 * address and with the same key, so what the page keeps stays with it. */
export function pushDrawer(
	id: string,
	history: HistoryLike = window.history
): void {
	entryKey(history);
	const state = stateOf(history);
	if (drawersIn(state).at(-1) === id) {
		return;
	}
	history.pushState({ ...state, [DRAWERS]: [...drawersIn(state), id] }, "");
}

/** A drawer closed by itself (its Close, a tap outside, a swipe, Escape):
 * its entry goes too, so the next Back leaves the page as it should. Only
 * when its entry is the one on show; after a link moved on, it stays. */
export function popDrawer(
	id: string,
	history: HistoryLike = window.history
): boolean {
	if (drawersIn(history.state).at(-1) !== id) {
		return false;
	}
	history.back();
	return true;
}

/** True while the entry on show still has the drawer open. */
export function drawerOpenIn(state: unknown, id: string): boolean {
	return drawersIn(state).includes(id);
}
