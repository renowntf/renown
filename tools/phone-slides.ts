// Tabs that slide on a phone, for phone-drawers.ts (#1225): on every page
// with tabs the next page and the mark on the open tab come along with the
// finger, and letting go finishes the way or goes back. Also a flick, both
// ends of a row, a tap, a page that was scrolled down, what else a finger
// does there, less motion, and a desktop. Each starts on the Play screen.

import { join } from "node:path";
import { sleep } from "bun";
import { TRADING_LIVE } from "../apps/web/src/components/trading-live";
import {
	awake,
	OPEN,
	PHONE,
	type Phone,
	type Screen,
	same,
	startPhone,
} from "./phone-browser";

/** A slide is over, and its page is the only one, after this. */
const REST_MS = 900;
/** The finger of a slow drag holds still this long, in its own time. */
const STILL_MS = 200;
/** A way of a finger: slow, or fast enough to decide by itself. */
const SLOW_MS = 800;
const FLICK_MS = 60;

/** A page with tabs: its row, and the page of its open tab. */
interface Tabs {
	/** Opens the drawer it is in. */
	drawer?: (phone: Phone) => Promise<void>;
	name: string;
	page: string;
	path: string;
	row: string;
}

const BELL = `document.querySelector('[data-testid="notification-bell"]')`;
const PAGE = '[data-slide="open"]';
const label = (name: string) => `[aria-label="${name}"]`;

const CONTRACTS: Tabs = {
	name: "contracts",
	page: PAGE,
	path: "contracts#drawer",
	row: label("Contracts"),
};
const STORE: Tabs = {
	name: "store",
	page: PAGE,
	path: "store",
	row: label("Mann Co. Store"),
};

const SCREENS: Tabs[] = [
	CONTRACTS,
	STORE,
	{ name: "loadout", page: PAGE, path: "loadout", row: label("Loadout") },
	{ name: "records", page: PAGE, path: "records", row: label("Records") },
	{
		name: "items",
		// The book beside it has pages of its own.
		page: `.rn-view > ${PAGE}`,
		path: "items",
		row: label("Items"),
	},
	{
		name: "book",
		page: `.cb-spread${PAGE}`,
		path: "items#book",
		row: label("Chapters"),
	},
	// Only once trading is switched on.
	...(TRADING_LIVE
		? [
				{
					name: "offers",
					page: `.tp-offers ${PAGE}`,
					path: "items#trade",
					row: label("Trade offers"),
				},
			]
		: []),
	{
		drawer: async (phone) => {
			await phone.until(awake(BELL), "a bell that works");
			await phone.tap(BELL, "the bell");
		},
		name: "bell",
		page: `${OPEN} ${PAGE}`,
		path: "",
		row: `${OPEN} ${label("Show")}`,
	},
	{
		name: "fight",
		page: `${OPEN} ${PAGE}`,
		path: "contracts?more=reports#community",
		row: `${OPEN} ${label("More about this fight")}`,
	},
];

const TAB = '[role="tab"], [aria-pressed]';

interface Stand {
	/** How many copies of the row stand in for it. */
	copies: number;
	/** The mark's way from the open tab to the one beside, 0 to 1. */
	mark: number | null;
	/** The place of the open tab in its row. */
	open: number;
	/** The open page's own move, and the one beside's place from it. */
	page: number;
	beside: number | null;
	tabs: number;
	/** The open tab is all in sight. */
	sight: boolean;
}

/** How the pages and the row stand. `to` is the tab the mark goes to. */
const standing = ({ page, row }: Tabs, to: number) =>
	`(() => {
		const row = document.querySelector(${JSON.stringify(row)});
		const tabs = [...row.querySelectorAll('${TAB}')];
		const open = tabs.findIndex((tab) => tab.matches('[aria-selected="true"], [aria-pressed="true"]'));
		const page = document.querySelector(${JSON.stringify(page)});
		const beside = page?.parentElement.querySelector(':scope > [data-slide="beside"]');
		const plate = row.parentElement.querySelector("[data-tab-plate]");
		const box = (el) => el.getBoundingClientRect();
		const from = tabs[open] && box(tabs[open]);
		const next = tabs[${to}] && box(tabs[${to}]);
		return {
			beside: beside ? Math.round(box(beside).left - box(page).left) : null,
			copies: row.parentElement.querySelectorAll("[data-tab-copy]").length,
			mark: plate && from && next && next.left !== from.left ? (box(plate).left - from.left) / (next.left - from.left) : null,
			open,
			page: page ? Math.round(new DOMMatrix(getComputedStyle(page).transform).m41) : 0,
			sight: Boolean(from) && from.left >= box(row).left - 1 && from.right <= box(row).right + 1,
			tabs: tabs.length,
		};
	})()`;

const stand = (phone: Phone, tabs: Tabs, to = -1) =>
	phone.read<Stand>(standing(tabs, to));

/** A place on the open page where nothing has a finger of its own. */
async function free(
	phone: Phone,
	{ page }: Tabs,
	x: number
): Promise<{ x: number; y: number }> {
	const y = await phone.read<number | null>(
		`(() => {
			const page = document.querySelector(${JSON.stringify(page)});
			const own = (el) => {
				for (let box = el; box && box !== document.body; box = box.parentElement) {
					const style = getComputedStyle(box);
					if (box.matches("input, textarea") || /none|pan-y/.test(style.touchAction) || (box.scrollWidth > box.clientWidth && /auto|scroll/.test(style.overflowX))) return true;
				}
				return false;
			};
			for (let y = 120; y < innerHeight - 90; y += 12) {
				const el = document.elementFromPoint(${x}, y);
				if (el && page.contains(el) && !own(el)) return y;
			}
			return null;
		})()`
	);
	if (y === null) {
		throw new Error("no place for a finger on the page");
	}
	return { x, y };
}

const near = (got: number | null, want: number, by: number, what: string) => {
	if (got === null || Math.abs(got - want) > by) {
		throw new Error(`${what}: wanted about ${want}, got ${got}`);
	}
};

/** One page, and the row as it always was. */
async function atRest(phone: Phone, tabs: Tabs, open: number, what: string) {
	await sleep(REST_MS);
	const at = await stand(phone, tabs);
	same(
		[at.open, at.page, at.beside, at.copies, at.sight],
		[open, 0, null, 0, true],
		`${what}: open tab, its page, one beside, copies, in sight`
	);
	same(
		await phone.read(
			"document.querySelectorAll('[data-slide-in], [data-sliding], [data-tab-lifted], [data-tab-marked]').length"
		),
		0,
		`${what}: nothing left of the slide`
	);
	return at;
}

async function visit(phone: Phone, site: string, tabs: Tabs): Promise<Stand> {
	await phone.open(`${site}${tabs.path}`);
	if (tabs.drawer) {
		await tabs.drawer(phone);
	}
	const row = `document.querySelector(${JSON.stringify(tabs.row)})`;
	await phone.until(
		`${awake(row)} && document.querySelector(${JSON.stringify(tabs.page)})`,
		`the tabs of ${tabs.name}`
	);
	// Its lists come in and the page takes taps.
	await sleep(REST_MS * 3);
	return stand(phone, tabs);
}

/** What the slide looked like on every frame of a tap. */
const WATCH = (tabs: Tabs, to: number) =>
	`void (() => { window.slid = []; const since = performance.now(); const look = () => { window.slid.push(${standing(tabs, to)}); if (performance.now() - since < 2500) requestAnimationFrame(look); }; look(); })()`;

export function slideChecks(
	site: string,
	pictures: string | null
): Record<string, (phone: Phone) => Promise<void>> {
	async function picture(phone: Phone, name: string) {
		if (pictures) {
			await phone.shot(join(pictures, `${name}.png`));
		}
	}
	/** A second phone, or a desktop, for the time of `use`. */
	async function on(screen: Partial<Screen>, use: (it: Phone) => Promise<void>) {
		const it = await startPhone({ ...PHONE, mobile: true, ...screen });
		try {
			await use(it);
		} finally {
			it.close();
		}
	}

	/** A slow drag to the next tab: half the way, then all of it. */
	async function slowDrag(phone: Phone, tabs: Tabs, name = tabs.name) {
		const { open } = await visit(phone, site, tabs);
		const finger = await phone.finger(await free(phone, tabs, 330));
		await finger.move({ x: -150 }, SLOW_MS);
		await finger.still(STILL_MS);
		await phone.until(
			`${standing(tabs, open + 1)}.beside !== null`,
			"the next page beside the open one"
		);
		const half = await stand(phone, tabs, open + 1);
		near(half.page, -145, 20, "the page is under the finger");
		same(half.open, open, "the tab is not open yet");
		const travel = half.beside ?? 0;
		near(half.mark, -half.page / travel, 0.05, "the mark comes along");
		await picture(phone, `slide-${name}`);
		await finger.move({ x: -110 }, SLOW_MS);
		await finger.still(STILL_MS);
		await finger.up();
		await atRest(phone, tabs, open + 1, "let go past the middle");
		await picture(phone, `slide-${name}-after`);
	}

	const everyPage = Object.fromEntries(
		SCREENS.map((tabs) => [
			`Tabs slide with a finger, ${tabs.name}`,
			(phone: Phone) => slowDrag(phone, tabs),
		])
	);

	return {
		...everyPage,
		"Tabs slide, light and dark": async () => {
			for (const scheme of ["light", "dark"] as const) {
				// biome-ignore lint/performance/noAwaitInLoops: one browser at a time.
				await on({ scheme }, async (phone) => {
					await slowDrag(phone, CONTRACTS, `contracts-${scheme}`);
					await slowDrag(phone, STORE, `store-${scheme}`);
				});
			}
		},
		"Tabs slide, a flick, and a drag let go too early": async (phone) => {
			const { open } = await visit(phone, site, CONTRACTS);
			const early = await phone.finger(await free(phone, CONTRACTS, 330));
			await early.move({ x: -120 }, SLOW_MS);
			await early.still(STILL_MS);
			await early.up();
			await atRest(phone, CONTRACTS, open, "let go too early");
			const flick = await phone.finger(await free(phone, CONTRACTS, 300));
			await flick.move({ x: -60 }, FLICK_MS);
			await flick.up();
			await atRest(phone, CONTRACTS, open + 1, "a flick");
			// Far over, and flicked back as it lets go.
			const back = await phone.finger(await free(phone, CONTRACTS, 340));
			await back.move({ x: -250 }, SLOW_MS);
			await back.move({ x: 60 }, FLICK_MS);
			await back.up();
			await atRest(phone, CONTRACTS, open + 1, "flicked back");
		},
		"Tabs slide, both ends give way a little": async (phone) => {
			const { tabs } = await visit(phone, site, CONTRACTS);
			for (const [open, x] of [
				[0, 200],
				[tabs - 1, -200],
			] as const) {
				// biome-ignore lint/performance/noAwaitInLoops: one end, then the other.
				await phone.tap(
					`document.querySelectorAll('${CONTRACTS.row} [role="tab"]')[${open}]`,
					"the tab at the end"
				);
				await atRest(phone, CONTRACTS, open, "the tab at the end");
				const finger = await phone.finger(
					await free(phone, CONTRACTS, x > 0 ? 60 : 330)
				);
				await finger.move({ x }, SLOW_MS);
				const at = await stand(phone, CONTRACTS);
				near(at.page, x / 4, 8, "the page gives way a little");
				same(at.beside, null, "no page beside it");
				await picture(phone, `slide-end-${open}`);
				await finger.up();
				await atRest(phone, CONTRACTS, open, "back at the end");
			}
		},
		"Tabs slide, a tap across two tabs": async (phone) => {
			for (const tabs of [CONTRACTS, STORE]) {
				// biome-ignore lint/performance/noAwaitInLoops: one page, then the next.
				const { open } = await visit(phone, site, tabs);
				const to = open + 2;
				const tab = `document.querySelectorAll('${tabs.row} [role="tab"]')[${to}]`;
				await phone.until(tab, "a tab two further on");
				await phone.read(WATCH(tabs, to));
				await phone.tap(tab, "a tab two further on");
				await atRest(phone, tabs, to, "the tapped tab");
				const seen = await phone.read<Stand[]>("window.slid");
				const way = seen.filter((at) => at.open === to && at.beside !== null);
				same(way.length > 2, true, `${tabs.name}: both pages move`);
				same(
					way.every((at, i) => at.page <= (way[i - 1]?.page ?? PHONE.width * 2)),
					true,
					`${tabs.name}: one way only, ${JSON.stringify(way.map((at) => at.page))}`
				);
				same(
					way.every((at) => (at.beside ?? 0) < 0),
					true,
					`${tabs.name}: the page that leaves is on the left`
				);
				same(
					seen.some((at) => at.copies === 2),
					true,
					`${tabs.name}: the mark glides`
				);
			}
		},
		"Tabs slide, from a page that is scrolled": async (phone) => {
			const { open } = await visit(phone, site, STORE);
			const box = `document.querySelector('${STORE.row}').closest("[data-screen-scroll]")`;
			await phone.read(`${box}.scrollTo({ top: 700, behavior: "instant" })`);
			await sleep(REST_MS);
			const down = await phone.read<number>(`${box}.scrollTop`);
			same(down > 300, true, `the store is scrolled, ${down}`);
			const finger = await phone.finger(await free(phone, STORE, 330));
			await finger.move({ x: -150 }, SLOW_MS);
			await finger.still(STILL_MS);
			await phone.until(
				`${standing(STORE, open + 1)}.beside !== null`,
				"the next page"
			);
			await picture(phone, "slide-scrolled");
			const before = await phone.read<number>(
				`Math.round(document.querySelector('[data-slide="beside"]').getBoundingClientRect().top)`
			);
			await finger.move({ x: -110 }, SLOW_MS);
			await finger.still(STILL_MS);
			await finger.up();
			await atRest(phone, STORE, open + 1, "from a scrolled page");
			await picture(phone, "slide-scrolled-after");
			const after = await phone.read<{ page: number; row: number }>(
				`(() => { const top = (words) => Math.round(document.querySelector(words).getBoundingClientRect().top); return { page: top('${STORE.page}'), row: top('${STORE.row}') }; })()`
			);
			same(after.row >= 0, true, `the row is in sight again, ${after.row}`);
			near(after.page, before, 2, "the next page stays where it came in");
		},
		"Tabs slide, what else a finger does there": async (phone) => {
			const { open } = await visit(phone, site, STORE);
			const box = `document.querySelector('${STORE.row}').closest("[data-screen-scroll]")`;
			const spot = await free(phone, STORE, 200);
			const up = await phone.finger({ ...spot, y: 600 });
			await up.move({ x: -20, y: -300 }, SLOW_MS);
			same((await stand(phone, STORE)).page, 0, "no slide while it scrolls");
			await up.up();
			await atRest(phone, STORE, open, "after a scroll");
			same(
				(await phone.read<number>(`${box}.scrollTop`)) > 100,
				true,
				"the page scrolled"
			);
			// The phone's own Back swipe starts at the edge.
			const edge = await phone.finger({ x: PHONE.width - 6, y: 500 });
			await edge.move({ x: -260 }, SLOW_MS);
			same((await stand(phone, STORE)).page, 0, "no slide from the edge");
			await edge.up();
			await atRest(phone, STORE, open, "from the edge");
			// A row that is longer than the screen scrolls under a finger.
			await visit(phone, site, SCREENS[5] as Tabs);
			const chapters = `document.querySelector('${label("Chapters")}')`;
			const long = await phone.read<boolean>(
				`${chapters}.scrollWidth > ${chapters}.clientWidth`
			);
			if (long) {
				const was = (await stand(phone, SCREENS[5] as Tabs)).open;
				await phone.drag(chapters, { x: -160 });
				await sleep(REST_MS);
				same(
					[
						await phone.read<boolean>(`${chapters}.scrollLeft > 60`),
						(await stand(phone, SCREENS[5] as Tabs)).open,
					],
					[true, was],
					"the row scrolled, the chapter stays"
				);
			}
		},
		"Tabs slide, less motion, and a desktop": async () => {
			await on({ still: true }, async (phone) => {
				const { open } = await visit(phone, site, CONTRACTS);
				const finger = await phone.finger(await free(phone, CONTRACTS, 330));
				await finger.move({ x: -150 }, 200);
				const at = await stand(phone, CONTRACTS);
				same([at.page, at.beside, at.copies], [0, null, 0], "nothing moves");
				await finger.up();
				await atRest(phone, CONTRACTS, open + 1, "the next tab is there");
			});
			await on({ height: 900, mobile: false, width: 1280 }, async (desktop) => {
				const { open } = await visit(desktop, site, CONTRACTS);
				await desktop.read(WATCH(CONTRACTS, open + 1));
				await desktop.tap(
					`document.querySelectorAll('${CONTRACTS.row} [role="tab"]')[${open + 1}]`,
					"the next tab"
				);
				await atRest(desktop, CONTRACTS, open + 1, "on a desktop");
				const seen = await desktop.read<Stand[]>("window.slid");
				same(
					seen.every((at) => at.page === 0 && at.copies === 0),
					true,
					"a desktop does not slide"
				);
				await picture(desktop, "slide-desktop");
			});
		},
	};
}
