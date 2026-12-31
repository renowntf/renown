// The phone drawers open on a page, and the history entry each one has of its
// own (same address, the open drawers' ids in history.state.rnDrawers), so
// Back closes the top drawer and the page stays.
//
// A drawer closed any other way takes its entry off with a step back, and a
// browser takes that step a moment later, not at once. One drawer often opens
// the next as it closes (Mission details, Pick missions), so the step back of
// the first used to land after the second had opened, and closed it too
// (#175). Here the two never cross: the new drawer takes over the entry the
// old one leaves behind, and while a step back of our own is on its way
// nothing else touches the history.
//
// A step back also stops a page that is still loading: the router drops it
// to "restore" the one on show. So a drawer left by a link, or by a button
// that goes to another page, leaves its entry behind until the new page is
// on show, and the step back waits for that. When Back comes to such an entry
// later, it goes on by itself to the page's own one: both show the same page,
// and a press that seems to do nothing is a fault (#966).
//
// The docs site has the same file (apps/fumadocs/src/lib/drawer-stack.ts);
// a test keeps the two alike (apps/web/src/lib/drawer-stack.test.ts).

const DRAWERS = "rnDrawers";
/** How long a step back may take before it counts as lost. A slow phone that
 * loads a page holds one for seconds; given up too soon, it lands as a
 * stranger's and the router drops that page (#587). */
const STEP_MS = 12_000;
/** How long a page that a drawer left for may take to load. */
const LEAVE_MS = 30_000;
/** How often the stack looks whether that page is on show yet. */
const LOOK_MS = 250;

export interface StackPage {
	history: Pick<History, "back" | "pushState" | "replaceState" | "state">;
	/** The address on show. */
	href: () => string;
	/** Runs `what` after `ms`, as setTimeout does. */
	later: (what: () => void, ms: number) => void;
	/** The time in milliseconds, as Date.now gives it. */
	now: () => number;
}

interface OpenDrawer {
	close: () => void;
	id: string;
	/** True once the drawer has its history entry. */
	placed: boolean;
}

/** The drawers open on a history entry, the top one last. */
export function drawersIn(state: unknown): string[] {
	if (!(state && typeof state === "object")) {
		return [];
	}
	const list = (state as Record<string, unknown>)[DRAWERS];
	return Array.isArray(list)
		? list.filter((id): id is string => typeof id === "string")
		: [];
}

/** The page a history entry belongs to: its key (back-entry.ts), or its
 * address where entries have none. */
function pageOf(state: unknown, href: string): string {
	const key =
		state && typeof state === "object"
			? (state as Record<string, unknown>).rnKey
			: undefined;
	return typeof key === "string" ? key : href;
}

export function drawerStack({ history, href, later, now }: StackPage) {
	let drawers: OpenDrawer[] = [];
	let made = 0;
	/** Our own step back while it is on its way: the drawers and the page it
	 * lands on, and the address the page had when it left. */
	let step: {
		href: string;
		ids: string;
		number: number;
		page: string;
	} | null = null;
	let steps = 0;
	/** Another page asked for: the address it was asked from, and until when
	 * it may take to come. */
	let leaving: { from: string; until: number } | null = null;
	/** The page whose own entry the browser came to last, until a drawer opens
	 * on it. An entry that a drawer left behind on that same page can then only
	 * be ahead of it: the visitor pressed Forward. */
	let landed: string | null =
		drawersIn(history.state).length === 0
			? pageOf(history.state, href())
			: null;

	/** True while a page asked for is on its way: the step back waits. */
	function onTheWay(): boolean {
		if (!leaving) {
			return false;
		}
		if (href() !== leaving.from || now() >= leaving.until) {
			leaving = null;
			return false;
		}
		later(settle, LOOK_MS);
		return true;
	}

	function mark(
		ids: string[],
		how: "pushState" | "replaceState",
		url?: string
	) {
		const state = (history.state ?? {}) as Record<string, unknown>;
		history[how]({ ...state, [DRAWERS]: ids }, "", url);
	}

	function stepBack() {
		steps += 1;
		const number = steps;
		step = {
			href: href(),
			ids: drawersIn(history.state).slice(0, -1).join(),
			number,
			page: pageOf(history.state, href()),
		};
		later(() => {
			if (step?.number === number) {
				step = null;
				settle(false);
			}
		}, STEP_MS);
		history.back();
	}

	/** Makes the history match the drawers that are open. */
	function settle(mayStepBack = true) {
		if (step) {
			return;
		}
		const here = drawersIn(history.state);
		const top = here
			.map((id) => drawers.some((drawer) => drawer.id === id))
			.lastIndexOf(true);
		const left = here.length - 1 - top;
		const waiting = drawers.filter((drawer) => !drawer.placed);
		if (mayStepBack && (left > 1 || (left === 1 && waiting.length === 0))) {
			if (!onTheWay()) {
				stepBack();
			}
			return;
		}
		let ids = here.slice(0, top + 1);
		let how: "pushState" | "replaceState" =
			left > 0 ? "replaceState" : "pushState";
		for (const drawer of waiting) {
			ids = [...ids, drawer.id];
			mark(ids, how);
			drawer.placed = true;
			how = "pushState";
			landed = null;
		}
	}

	return {
		/** Another page was asked for (a link, a button that goes there): a
		 * drawer that closes for it keeps its entry until that page is on
		 * show. */
		leave() {
			leaving = { from: href(), until: now() + LEAVE_MS };
		},
		/** The browser moved to another entry. True when that was only our own
		 * step back, which nothing else on the page needs to know about. */
		moved(state: unknown): boolean {
			const shown = drawersIn(state);
			// The visitor may press Back at the same moment and land elsewhere.
			const own =
				step?.ids === shown.join() && step.page === pageOf(state, href())
					? step
					: null;
			if (own) {
				step = null;
			}
			const shut = drawers.filter(
				(drawer) => drawer.placed && !shown.includes(drawer.id)
			);
			drawers = drawers.filter((drawer) => !shut.includes(drawer));
			for (const drawer of shut.reverse()) {
				drawer.close();
			}
			if (own && own.href !== href()) {
				// The address changed while the drawer was open (another playlist
				// was picked in it): the page under it keeps the new one.
				mark(shown, "replaceState", own.href);
			}
			const page = pageOf(state, href());
			// Back came to an entry that a drawer left behind (not Forward).
			const stale = drawers.length === 0 && shown.length > 0 && landed !== page;
			landed = shown.length === 0 ? page : null;
			if (stale) {
				leaving = null;
			}
			if (own || shut.length > 0 || stale) {
				settle();
			}
			return own !== null && shut.length === 0;
		},
		/** A drawer opened. Gives back what to call when it has closed. */
		open(close: () => void): () => void {
			made += 1;
			const id = `${Date.now().toString(36)}-${made}`;
			drawers.push({ close, id, placed: false });
			settle();
			return () => {
				const before = drawers.length;
				drawers = drawers.filter((drawer) => drawer.id !== id);
				if (drawers.length < before) {
					// A moment later: what closed it may open the next drawer, or
					// go to another page, which leaves this entry behind.
					later(settle, 0);
				}
			};
		},
	};
}

let shared: ReturnType<typeof drawerStack> | null = null;

/** The stack of the page in this tab. */
export function pageDrawers(): ReturnType<typeof drawerStack> {
	if (shared) {
		return shared;
	}
	const stack = drawerStack({
		history: window.history,
		href: () => window.location.href,
		later: (what, ms) => window.setTimeout(what, ms),
		now: () => Date.now(),
	});
	// The router needs to know nothing of our own steps. It hears them all the
	// same when it listened first (on window, listeners run in the order they
	// were added) and drops a page it is still loading: that is why a step back
	// waits for a page that was asked for (leave).
	window.addEventListener(
		"popstate",
		(event) => {
			if (stack.moved(event.state)) {
				event.stopImmediatePropagation();
			}
		},
		true
	);
	// A tap on a link to another page, before the link's own handler runs.
	document.addEventListener(
		"click",
		(event) => {
			const link =
				event.target instanceof Element
					? event.target.closest("a[href]")
					: null;
			if (
				link instanceof HTMLAnchorElement &&
				!(link.target || link.hasAttribute("download")) &&
				!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) &&
				link.href.split("#")[0] !== window.location.href.split("#")[0]
			) {
				stack.leave();
			}
		},
		true
	);
	shared = stack;
	return stack;
}

/** A button in a drawer is about to go to another page (router.push): the
 * drawer's step back waits for it. */
export function leavingPage(): void {
	pageDrawers().leave();
}
