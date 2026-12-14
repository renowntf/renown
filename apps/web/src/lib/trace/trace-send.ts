// Sends a browser error to the API's trace store (apps/server routes/trace.ts)
// with what staff need to find it again: an error id the player can read off
// the screen, the stack, the page, this build, the browser and the player's
// last steps (trace-trail.ts). Sent with sendBeacon as text, so it leaves even
// while the page unloads and asks the API for no preflight. The same id goes
// to Plausible as an "Error" event, so error counts sit beside the visits.

import { env } from "@renown/env/web";

import { BUILD_COMMIT, BUILD_ID, BUILD_VERSION } from "../build-id";
import {
	addCrumb,
	newErrorId,
	noteLastError,
	readCrumbs,
	readRequestIds,
	sessionStore,
} from "./trace-trail";

export type ErrorKind = "error" | "render" | "unhandled";

/** Errors that are noise from outside the site's code. */
const IGNORED = [
	/ResizeObserver loop/,
	/^Script error\.?$/,
	/(?:chrome|moz|safari(?:-web)?)-extension:\/\//,
];

/** One page load sends at most this many; an error loop stops here. */
const MAX_PER_PAGE = 10;
/** The same message again within this long is not sent again. */
const REPEAT_MS = 10_000;

const sent = new Map<string, number>();
let sentCount = 0;
/** Errors already given an id: a boundary and the window see the same one. */
const known = new WeakMap<object, string>();

declare global {
	interface Window {
		plausible?: (event: string, options?: { props: object }) => void;
	}
}

/** The browser, its screen, theme and language. */
export function clientContext() {
	const root = document.documentElement;
	return {
		lang: navigator.language.slice(0, 20),
		theme: root.classList.contains("dark") ? "dark" : "light",
		ua: navigator.userAgent.slice(0, 400),
		viewport: `${window.innerWidth}x${window.innerHeight}`,
	};
}

export const BUILD_CONTEXT = {
	...(BUILD_COMMIT ? { commit: BUILD_COMMIT } : {}),
	id: BUILD_ID.slice(0, 64),
	...(BUILD_VERSION ? { version: BUILD_VERSION } : {}),
};

/** The page's address without its fragment, its query capped. */
export function pageUrl(): string {
	const { pathname, search } = window.location;
	return `${pathname}${search}`.slice(0, 600);
}

function messageOf(error: unknown): { message: string; stack?: string } {
	if (error instanceof Error) {
		const digest = (error as Error & { digest?: string }).digest;
		const name = error.name && error.name !== "Error" ? `${error.name}: ` : "";
		return {
			message: `${name}${error.message}${digest ? ` (digest ${digest})` : ""}`,
			stack: error.stack?.slice(0, 16_000),
		};
	}
	return { message: String(error) };
}

function ignored(message: string, stack: string | undefined): boolean {
	return IGNORED.some(
		(pattern) => pattern.test(message) || pattern.test(stack ?? "")
	);
}

/**
 * Sends an error and answers its id. The same error object answers the same
 * id; an ignored or repeated one answers an id that is not sent.
 */
export function reportClientError(
	error: unknown,
	kind: ErrorKind,
	source: "renown-web" = "renown-web"
): string {
	if (typeof error === "object" && error !== null) {
		const id = known.get(error);
		if (id) {
			return id;
		}
	}
	const errorId = newErrorId();
	if (typeof error === "object" && error !== null) {
		known.set(error, errorId);
	}
	const { message, stack } = messageOf(error);
	const now = Date.now();
	const repeat = now - (sent.get(message) ?? 0) < REPEAT_MS;
	if (ignored(message, stack) || repeat || sentCount >= MAX_PER_PAGE) {
		return errorId;
	}
	sent.set(message, now);
	sentCount += 1;
	const store = sessionStore();
	const payload = {
		breadcrumbs: readCrumbs(store),
		build: BUILD_CONTEXT,
		client: clientContext(),
		errorId,
		kind,
		message: message.slice(0, 2000) || "Unknown error",
		requestIds: readRequestIds(store),
		route: window.location.pathname.slice(0, 300),
		source,
		stack,
		url: pageUrl(),
	};
	addCrumb(store, "error", `${errorId} ${message.slice(0, 120)}`);
	noteLastError(store, errorId);
	const url = new URL("/api/renown/trace/client", env.NEXT_PUBLIC_SERVER_URL);
	const body = JSON.stringify(payload);
	try {
		const queued = navigator.sendBeacon?.(
			url,
			new Blob([body], { type: "text/plain" })
		);
		if (!queued) {
			void fetch(url, {
				body,
				credentials: "include",
				headers: { "content-type": "text/plain" },
				keepalive: true,
				method: "POST",
			}).catch(() => undefined);
		}
	} catch {
		// The trace store is out of reach: the page goes on.
	}
	window.plausible?.("Error", {
		props: { errorId, kind, route: payload.route },
	});
	return errorId;
}
