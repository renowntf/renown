// Does the search go on when a merc looks at another tab? On the live site a
// merc searches for a game, the page is told that its tab is hidden, and this
// counts how often it still asks about the party. The API passes over a
// ticket nobody asked about for 30 seconds, so a tab that stops asking costs
// the merc their match (#407). A second press of "Find a game", as from
// another window, must keep the place in line (#409).
//
//   gh workflow run signed-in.yml -f check=hidden

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PartyStatus } from "@renown/game-data";
import type { Page, Request } from "playwright-core";

import { ask, DESKTOP, openBrowser, openScreen, signIn } from "./browser";
import { API, type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PARTY = "/api/renown/party";
const PAGE_MS = 45_000;
const SETTLE_MS = 6000;
const REPORT_MS = 15_000;
/** Longer than a ticket lives without a question (TICKET_IDLE_MS). */
const HIDDEN_MS = 45_000;
const SHOWN_MS = 15_000;
/** The longest wait between two questions that is still safe. */
const SAFE_GAP_MS = 15_000;

/** Runs in the page: what a browser says when the merc opens another tab. */
function hideTab(state: "hidden" | "visible") {
	Object.defineProperty(document, "visibilityState", {
		configurable: true,
		get: () => state,
	});
	Object.defineProperty(document, "hidden", {
		configurable: true,
		get: () => state === "hidden",
	});
	document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}

/** Counts how often a page asks about the party in a stretch of time, and how
 * often its own clock ticks: a page that stands still proves nothing. */
async function askedIn(page: Page, forMs: number) {
	const times = [Date.now()];
	const count = (request: Request) => {
		// With no input for a while the page adds that to the address (?idle=1).
		const [address] = request.url().split("?");
		if (request.method() === "GET" && address === `${API}${PARTY}`) {
			times.push(Date.now());
		}
	};
	page.on("request", count);
	const ticks = page.evaluate(
		(ms) =>
			new Promise<number>((resolve) => {
				let ran = 0;
				const clock = setInterval(() => {
					ran += 1;
				}, 1000);
				setTimeout(() => {
					clearInterval(clock);
					resolve(ran);
				}, ms);
			}),
		forMs
	);
	await page.waitForTimeout(forMs);
	page.off("request", count);
	const asked = times.length - 1;
	times.push(Date.now());
	const waits = times.slice(1).map((at, index) => at - (times[index] ?? at));
	return { asked, longest: Math.max(...waits), ticks: await ticks };
}

const stack = await startStack();
const browser = await openBrowser(stack);
const lines: string[] = [];
let wrong = 0;
const say = (good: boolean, line: string) => {
	wrong += good ? 0 : 1;
	lines.push(`${good ? "GOOD" : "WRONG"} ${line}`);
	console.log(lines.at(-1));
};

/** A signed-in merc on Play, in a window of their own. */
async function onPlay(merc: Merc, searches: boolean) {
	const page = await signIn(await openScreen(browser, DESKTOP), merc);
	await ask(page, `${PARTY}/create`, {});
	const { queue } = searches
		? await ask<PartyStatus>(page, `${PARTY}/queue`, {})
		: { queue: null };
	await page.goto(`${SITE}/play`, { timeout: PAGE_MS });
	await page.waitForTimeout(SETTLE_MS);
	return { page, queue };
}

// A full server, so that the search goes on. It reports as a real one does,
// or the API would take it for gone.
await stack.serverUp();
const reporting = setInterval(() => {
	stack.serverUp().catch((error) => console.log(String(error)));
}, REPORT_MS);

const merc = stack.merc(1, "Test Merc One");
const other = stack.merc(2, "Test Merc Two");
const [searching, resting] = await Promise.all([
	onPlay(merc, true),
	onPlay(other, false),
]);
const shown = await askedIn(searching.page, SHOWN_MS);
say(
	shown.asked > 0,
	`on screen for ${SHOWN_MS / 1000} s while searching: asked ${shown.asked} times, the page's clock ticked ${shown.ticks} times`
);
await Promise.all(
	[searching, resting].map(({ page }) => page.evaluate(hideTab, "hidden"))
);
const [search, rest] = await Promise.all([
	askedIn(searching.page, HIDDEN_MS),
	askedIn(resting.page, HIDDEN_MS),
]);
say(
	search.longest <= SAFE_GAP_MS,
	`hidden for ${HIDDEN_MS / 1000} s while searching: asked ${search.asked} times, longest wait ${(search.longest / 1000).toFixed(1)} s, the page's clock ticked ${search.ticks} times`
);
say(
	rest.asked <= 1,
	`hidden for ${HIDDEN_MS / 1000} s without a search: asked ${rest.asked} times`
);

const press = await stack.away(merc);
const again = (await press(`${PARTY}/queue`, {})) as PartyStatus;
const since = searching.queue?.joinedAt;
say(
	Boolean(since) && again.queue?.joinedAt === since,
	`second press of Find a game: in line since ${since}, then ${again.queue?.joinedAt}`
);
await searching.page.evaluate(hideTab, "visible");
await searching.page.waitForTimeout(SETTLE_MS);
// The picture is a bonus: the lines above are the result.
await searching.page
	.screenshot({ path: join(folder, "search.png") })
	.catch((error) => console.log(`No picture: ${String(error)}`));

clearInterval(reporting);
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(wrong > 0 ? 1 : 0);
