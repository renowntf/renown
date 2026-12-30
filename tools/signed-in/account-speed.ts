// How fast is the account page for a merc who is signed in? site-speed.ts sees
// it signed out only. Opens /account of the live site a few times, one visit
// after the other and each with nothing stored but the sign-in, on the slowed
// phone of site-speed.ts ("LCP seen"). Every second visit is of a merc who was
// here before: the page then knows them and asks for their session at once
// (apps/web/src/lib/early-session.ts). report.txt has a table: the largest
// thing drawn (LCP) with its element and what it waited for, the page's jumps
// (CLS) and the answer to a tap on the time zone (INP). account-speed.json has
// every step.
//
//   gh workflow run signed-in.yml -f check=account-speed
//
// The page and its files are the live site's. The API's answers come from this
// run's machine, slowed like the rest: how long the live API and its database
// take is not in these numbers. Nor are the visit counters' two scripts, which
// every signed-in check leaves out and site-speed.ts does not.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";

import { LAST_PLAYER_KEY } from "../../apps/web/src/lib/merc-mark";
import { openBrowser, openScreen, PHONE, signIn } from "./browser";
import { SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
/** Half of them of a merc the browser knows. */
const VISITS = 10;
const TAPS = 3;
const PAGE_MS = 60_000;
/** Time for what comes after the page itself: its own lists, late jumps. */
const SETTLE_MS = 5000;
/** Time for an answer to a tap to be drawn and written down. */
const ANSWER_MS = 1500;

// The phone Lighthouse holds the browser to in site-speed.ts.
const SCREEN = { height: 823, width: 412 };
const PIXELS = 1.75;
const PHONE_SLOWER = 4;
const LATENCY_MS = 562.5;
const BYTES_PER_KILOBIT = 1024 / 8;
const DOWN = 1474.56 * BYTES_PER_KILOBIT;
const UP = 675 * BYTES_PER_KILOBIT;

interface Paint {
	/** When it was drawn. */
	at: number;
	element: string;
	/** When its file was asked for and had come; 0 for text. */
	asked: number;
	loaded: number;
	url: string;
}
interface Jump {
	at: number;
	moved: string[];
	value: number;
}
interface Seen {
	jumps: Jump[];
	paints: Paint[];
	/** When the merc's own page stood in place of the grey bars. */
	shown: number;
	taps: { at: number; name: string; total: number }[];
}
interface Visit extends Omit<Seen, "taps"> {
	firstByte: number;
	firstPaint: number;
	number: number;
	pixels: number;
	/** The browser knows the merc from an earlier visit. */
	returning: boolean;
	/** Null when the page could not be tapped. */
	taps: Seen["taps"] | null;
}

/** Runs in the page before its own code: writes down what is drawn, what
 * jumps and how long a tap waits, all in ms after the visit began. */
function watch() {
	interface Entry extends PerformanceEntry {
		element?: Element | null;
		hadRecentInput?: boolean;
		interactionId?: number;
		sources?: { node?: Node | null }[];
		url?: string;
		value?: number;
	}
	const seen: Seen = { jumps: [], paints: [], shown: 0, taps: [] };
	Object.assign(window, { accountSeen: seen });
	const nameOf = (node?: Node | null) => {
		const names: string[] = [];
		let at = node instanceof Element ? node : (node?.parentElement ?? null);
		while (at && at !== document.body && names.length < 3) {
			names.unshift([at.localName, ...at.classList].join("."));
			at = at.parentElement;
		}
		return names.join(" > ") || "gone from the page";
	};
	const observe = (
		type: string,
		note: (entry: Entry) => void,
		more: object = {}
	) => {
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				note(entry as Entry);
			}
		}).observe({ buffered: true, type, ...more });
	};
	observe("largest-contentful-paint", (entry) => {
		const [file] = entry.url
			? (performance.getEntriesByName(
					entry.url,
					"resource"
				) as PerformanceResourceTiming[])
			: [];
		seen.paints.push({
			asked: file?.requestStart ?? 0,
			at: entry.startTime,
			element: nameOf(entry.element),
			loaded: file?.responseEnd ?? 0,
			url: entry.url ?? "",
		});
	});
	observe("layout-shift", (entry) => {
		if (!entry.hadRecentInput) {
			seen.jumps.push({
				at: entry.startTime,
				moved: (entry.sources ?? []).map(({ node }) => nameOf(node)),
				value: entry.value ?? 0,
			});
		}
	});
	observe(
		"event",
		(entry) => {
			if (entry.interactionId) {
				seen.taps.push({
					at: entry.startTime,
					name: entry.name,
					total: entry.duration,
				});
			}
		},
		{ durationThreshold: 16 }
	);
	const page = new MutationObserver(() => {
		if (document.querySelector('[data-testid="account-page"]')) {
			seen.shown = performance.now();
			page.disconnect();
		}
	});
	page.observe(document, { childList: true, subtree: true });
}

/** Holds the page to the line, the processor and the screen of the phone. */
async function slowDown(page: Page) {
	const phone = await page.context().newCDPSession(page);
	await phone.send("Network.enable");
	await phone.send("Network.emulateNetworkConditions", {
		downloadThroughput: DOWN,
		latency: LATENCY_MS,
		offline: false,
		uploadThroughput: UP,
	});
	await phone.send("Emulation.setCPUThrottlingRate", { rate: PHONE_SLOWER });
	await phone.send("Emulation.setDeviceMetricsOverride", {
		...SCREEN,
		deviceScaleFactor: PIXELS,
		mobile: true,
	});
}

const readSeen = (page: Page) =>
	page.evaluate(() => (window as unknown as { accountSeen: Seen }).accountSeen);

/** Opens the list of time zones and closes it again, picking nothing. */
async function tapZones(page: Page) {
	const box = page
		.getByTestId("account-page")
		.getByRole("button", { name: "Time zone" });
	const drawer = page.locator(".tf-drop-drawer").first();
	for (let i = 0; i < TAPS; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one finger, one tap at a time.
		await box.tap({ timeout: PAGE_MS });
		await drawer.waitFor({ timeout: PAGE_MS });
		await page.waitForTimeout(ANSWER_MS);
		await page.keyboard.press("Escape");
		await drawer.waitFor({ state: "hidden", timeout: PAGE_MS });
		await page.waitForTimeout(ANSWER_MS);
	}
}

type Cookies = Awaited<ReturnType<BrowserContext["cookies"]>>;

/** One visit of the signed-in merc with nothing in the browser's cache. */
async function visit(cookies: Cookies, number: number): Promise<Visit> {
	const returning = number % 2 === 0;
	// `leaving`: Playwright's own filter would hold up every request.
	const context = await openScreen(browser, SCREEN, "dark", { leaving: true });
	try {
		await context.addCookies(cookies);
		await context.addInitScript(watch);
		if (returning) {
			await context.addInitScript(
				(key) => localStorage.setItem(key, "a-merc-of-an-earlier-visit"),
				LAST_PLAYER_KEY
			);
		}
		const page = await context.newPage();
		await slowDown(page);
		await page.goto(`${SITE}/account`, { timeout: PAGE_MS });
		await page.getByTestId("account-page").waitFor({ timeout: PAGE_MS });
		await page.waitForTimeout(SETTLE_MS);
		// The first tap ends the browser's search for the largest thing.
		const { jumps, paints, shown } = await readSeen(page);
		const times = await page.evaluate(() => {
			const [opened] = performance.getEntriesByType(
				"navigation"
			) as PerformanceNavigationTiming[];
			const [painted] = performance.getEntriesByName("first-contentful-paint");
			return {
				firstByte: opened?.responseStart ?? 0,
				firstPaint: painted?.startTime ?? 0,
				pixels: devicePixelRatio,
			};
		});
		// A tap that fails is "not measured"; the loading still counts.
		const taps = await tapZones(page).then(
			async () => (await readSeen(page)).taps,
			(error: Error) => {
				say(`Visit ${number}, taps: ${error.message.split("\n")[0]}`);
				return null;
			}
		);
		// The picture is for people: the numbers count without it.
		await page
			.screenshot({
				path: join(folder, `account-${number}.png`),
				timeout: PAGE_MS,
			})
			.catch((error: Error) =>
				say(`Visit ${number}, no picture: ${error.message.split("\n")[0]}`)
			);
		return { ...times, jumps, number, paints, returning, shown, taps };
	} finally {
		await context.close();
	}
}

/** The CLS: the worst burst of jumps, at most 1 s apart and 5 s in all. */
function worstJumps(jumps: Jump[]): number {
	let [worst, sum, first, last] = [0, 0, 0, 0];
	for (const { at, value } of jumps) {
		if (sum > 0 && at - last < 1000 && at - first < 5000) {
			sum += value;
		} else {
			first = at;
			sum = value;
		}
		last = at;
		worst = Math.max(worst, sum);
	}
	return worst;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The slowest answer to a tap. Null when the page could not be tapped. */
function slowestTap({ taps }: Visit): number | null {
	// Escape closes the list and is no tap. No entry: drawn within 16 ms.
	const fingers = taps?.filter(({ name }) => !name.startsWith("key"));
	return fingers ? Math.max(16, ...fingers.map(({ total }) => total)) : null;
}

function row(one: Visit): string {
	const paint = one.paints.at(-1);
	const tap = slowestTap(one);
	const cells = [
		`${one.number}${one.returning ? ", was here before" : ""}`,
		seconds(one.firstByte),
		seconds(one.firstPaint),
		paint ? seconds(paint.at) : "not measured",
		paint ? `\`${paint.element}\`` : "",
		paint?.loaded
			? `asked ${seconds(paint.asked)}, loaded ${seconds(paint.loaded)}`
			: "no file",
		seconds(one.shown),
		worstJumps(one.jumps).toFixed(3),
		tap === null ? "not measured" : `${Math.round(tap)} ms`,
	];
	return `| ${cells.join(" | ")} |`;
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** One line for the middle visit of these. */
function middle(name: string, some: Visit[]): string {
	const largest = some.flatMap(({ paints }) => paints.at(-1)?.at ?? []);
	const taps = some.flatMap((one) => slowestTap(one) ?? []);
	return [
		`${name}, middle visit: largest ${largest.length > 0 ? seconds(median(largest)) : "not measured"} (goal under 2.5 s)`,
		`own page shown ${seconds(median(some.map(({ shown }) => shown)))}`,
		`jumps ${median(some.map(({ jumps }) => worstJumps(jumps))).toFixed(3)} (goal under 0.1)`,
		`tap ${taps.length > 0 ? `${Math.round(median(taps))} ms` : "not measured"} (goal under 200 ms)`,
	].join(", ");
}

const lines: string[] = [];
function say(line: string) {
	lines.push(line);
	console.log(line);
}

const stack = await startStack();
const browser = await openBrowser(stack);
const visits: Visit[] = [];
try {
	const signedIn = await openScreen(browser, PHONE);
	await signIn(signedIn, stack.merc(1, "Test Merc One"));
	const cookies = await signedIn.cookies();
	await signedIn.close();
	for (let number = 1; number <= VISITS; number += 1) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one visit after the other, so none slows another down.
			visits.push(await visit(cookies, number));
		} catch (error) {
			say(`Visit ${number}: FAILED ${(error as Error).message.split("\n")[0]}`);
		}
	}
} catch (error) {
	say(`FAILED: ${(error as Error).message}`);
}

// A visit without the phone's slow line would look better than it is.
const slowed = visits.every(
	({ firstByte, pixels }) => firstByte >= LATENCY_MS && pixels === PIXELS
);
if (visits.length > 0) {
	say(`/account signed in, ${visits.length} of ${VISITS} visits measured`);
	say(
		"| Visit | First byte | First drawn | Largest drawn | Its element | Its file | Own page shown | Jumps | Tap |"
	);
	say("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
	for (const one of visits) {
		say(row(one));
	}
	for (const returning of [false, true]) {
		const some = visits.filter((one) => one.returning === returning);
		if (some.length > 0) {
			say(middle(returning ? "Was here before" : "First visit", some));
		}
	}
	const moved = visits.flatMap(({ jumps }) =>
		jumps.flatMap((jump) => jump.moved)
	);
	for (const name of new Set(moved)) {
		say(`Jumped: ${name}`);
	}
	if (!slowed) {
		say("FAILED: a visit was not held to the slowed phone, so do not use it");
	}
}
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
writeFileSync(
	join(folder, "account-speed.json"),
	JSON.stringify(visits, null, "\t")
);
await browser.close();
stack.close();
process.exit(visits.length === VISITS && slowed ? 0 : 1);
