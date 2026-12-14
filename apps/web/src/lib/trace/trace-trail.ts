// The player's last steps on this tab, kept so an error or a report can say
// what led to it: pages opened, buttons pressed and calls to the API with
// their status and request id. Kept in sessionStorage, so a reload or Back
// keeps the trail; nothing typed into a field is ever kept. Plain storage
// in, so it is tested without a browser (trace-trail.test.ts).

/** One step: when, what kind and a short line. */
export interface Crumb {
	at: number;
	text: string;
	type: "api" | "click" | "error" | "nav";
}

/** The part of sessionStorage the trail uses. */
export interface TrailStore {
	getItem: (key: string) => string | null;
	setItem: (key: string, value: string) => void;
}

const CRUMBS_KEY = "rn-trace-crumbs";
const REQUESTS_KEY = "rn-trace-requests";
const LAST_ERROR_KEY = "rn-trace-last-error";

/** Steps kept; the server takes up to 40. */
export const MAX_CRUMBS = 30;
/** API request ids kept; the server takes up to 20. */
export const MAX_REQUEST_IDS = 20;
/** A report attaches the tab's last error while it is this fresh. */
export const LAST_ERROR_FRESH_MS = 30 * 60_000;

const ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const ERROR_ID = /^E-[2-9A-Z]{8}$/;
/** A match: the run id the game server gives each run, map and start time. */
export const MATCH_ID = /^[a-z0-9_]{2,48}-\d{9,11}$/;
export const REPORT_ID = /^R-[2-9A-Z]{8}$/;
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** "E-7KQ2M9XA": the id a player reads off an error screen. */
export function newErrorId(random: () => number = Math.random): string {
	let id = "E-";
	for (let index = 0; index < 8; index += 1) {
		id += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
	}
	return id;
}

/** sessionStorage, or nothing where the browser refuses it. */
export function sessionStore(): TrailStore | null {
	try {
		return typeof window === "undefined" ? null : window.sessionStorage;
	} catch {
		return null;
	}
}

function readList<T>(store: TrailStore | null, key: string): T[] {
	try {
		const value: unknown = JSON.parse(store?.getItem(key) ?? "[]");
		return Array.isArray(value) ? (value as T[]) : [];
	} catch {
		return [];
	}
}

function writeList(store: TrailStore | null, key: string, list: unknown[]) {
	try {
		store?.setItem(key, JSON.stringify(list));
	} catch {
		// Storage full or refused: the trail stays as it was.
	}
}

/** Adds a step; the oldest go once there are more than MAX_CRUMBS. */
export function addCrumb(
	store: TrailStore | null,
	type: Crumb["type"],
	text: string,
	now: number = Date.now()
): void {
	const line = text.replace(/\s+/g, " ").trim().slice(0, 200);
	if (!line) {
		return;
	}
	const list = readList<Crumb>(store, CRUMBS_KEY);
	const last = list.at(-1);
	if (last && last.type === type && last.text === line) {
		return;
	}
	list.push({ at: now, text: line, type });
	writeList(store, CRUMBS_KEY, list.slice(-MAX_CRUMBS));
}

export function readCrumbs(store: TrailStore | null): Crumb[] {
	return readList<Crumb>(store, CRUMBS_KEY).filter(
		(crumb) =>
			typeof crumb?.at === "number" &&
			typeof crumb.text === "string" &&
			typeof crumb.type === "string"
	);
}

/** Keeps an API request's id, newest last. */
export function noteRequestId(store: TrailStore | null, id: string): void {
	if (!REQUEST_ID.test(id)) {
		return;
	}
	const list = readList<string>(store, REQUESTS_KEY).filter(
		(known) => known !== id
	);
	list.push(id);
	writeList(store, REQUESTS_KEY, list.slice(-MAX_REQUEST_IDS));
}

export function readRequestIds(store: TrailStore | null): string[] {
	return readList<string>(store, REQUESTS_KEY).filter(
		(id) => typeof id === "string" && REQUEST_ID.test(id)
	);
}

/** Remembers the tab's last error id for the report form. */
export function noteLastError(
	store: TrailStore | null,
	errorId: string,
	now: number = Date.now()
): void {
	writeList(store, LAST_ERROR_KEY, [errorId, now]);
}

/** The tab's last error id while it is fresh, else null. */
export function lastErrorId(
	store: TrailStore | null,
	now: number = Date.now()
): string | null {
	const [id, at] = readList<unknown>(store, LAST_ERROR_KEY);
	if (typeof id !== "string" || !ERROR_ID.test(id) || typeof at !== "number") {
		return null;
	}
	return now - at <= LAST_ERROR_FRESH_MS ? id : null;
}

/** API calls polled all the time: kept off the trail while they succeed. */
const QUIET_API =
	/\/api\/renown\/(?:live|watch|events|activity|chat\/stream|server-live|notifications\/count)/;

/** "GET /api/renown/me 200": the step an API call leaves, or null to skip. */
export function apiCrumbText(
	method: string,
	url: URL,
	status: number,
	requestId: string | null
): string | null {
	if (status < 400 && QUIET_API.test(url.pathname)) {
		return null;
	}
	const id = requestId ? ` ${requestId.slice(0, 64)}` : "";
	return `${method.toUpperCase()} ${url.pathname} ${status || "failed"}${id}`;
}

/** What a press reads as: the control's name, never what a field holds. */
export function clickCrumbText(target: {
	ariaLabel: string | null;
	tag: string;
	text: string;
	testId: string | null;
}): string | null {
	const name = (target.ariaLabel || target.text).replace(/\s+/g, " ").trim();
	if (!(name || target.testId)) {
		return null;
	}
	const label = name.slice(0, 60) || target.testId;
	return `${target.tag} "${label}"`;
}
