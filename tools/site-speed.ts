// How fast the live site is on a mid-range phone: the Core Web Vitals and
// the weight of every main page, as one table (#322).
//
//   bun tools/site-speed.ts --pages            the pages, as JSON
//   bun tools/site-speed.ts <folder> <page>    measures one page
//   bun tools/site-speed.ts <folder> --table   one table of the pages measured
//
// The full reports and the rows go to the folder.
//
// Runs on GitHub runners only (.github/workflows/site-speed.yml), each page on
// a machine of its own so that no page slows another down: it opens the page a
// few times in Chrome, one visit after the other, never as a load test.
// Lighthouse gives the largest paint (LCP), the time the page is too busy to
// answer (TBT), the layout shift (CLS) and the bytes, as a mid-range phone on
// slow 4G would have them. It works the LCP out from every byte the page asks
// for, so the same visits are also made on a line and a processor that really
// are that slow: "LCP seen" is when the largest thing was drawn there.
// Lighthouse taps nothing, so the answer to a tap
// (INP) comes from real taps in a Chrome slowed down four times: one as soon
// as the menu button is there, while the page still loads ("Early tap"), and
// two on the loaded page. The log and
// <page>-taps.json say what each tap waited for. TAPS_ONLY=1 measures only
// the taps, in a minute or two.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sleep } from "bun";
import { PHONE, type Phone, startPhone } from "./phone-browser";

const LIGHTHOUSE = "lighthouse@12.8.2";
const site = (process.env.SITE_URL ?? "https://renown.tf").replace(/\/$/, "");
const [first = "", second = ""] = process.argv.slice(2);
const folder = resolve(first);
const RUNS = 3;
const PAGES = [
	"/",
	"/play",
	"/contracts",
	"/mann-co",
	"/pass",
	"/records",
	"/live",
	"/loadout",
	"/stats",
	// No menu button on these two, so their taps stay "not measured".
	"/login",
	"/account",
];
const MENU = `document.querySelector('[data-testid="system-menu-button"]')`;
const MENU_OPEN = `document.querySelector(".pt-sheet.sm")`;
/** Time for an answer to a tap to be drawn and written down. */
const ANSWER_MS = 1500;
/** A menu that is not open by then never got the tap. */
const LOST_MS = 6000;
/** How much slower than the runner a mid-range phone is, as in Lighthouse. */
const PHONE_SLOWER = 4;
const TAPS_ONLY = process.env.TAPS_ONLY === "1";

/** In the page: writes down every tap's wait, and what kept the page busy
 * around it (Chrome's long animation frames), all in ms. */
const WATCH_TAPS = `(() => {
	const seen = { frames: [], taps: [] };
	window.tapsSeen = seen;
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) {
			if (entry.interactionId) {
				seen.taps.push({
					at: Math.round(entry.startTime),
					drawing: Math.round(entry.startTime + entry.duration - entry.processingEnd),
					handlers: Math.round(entry.processingEnd - entry.processingStart),
					name: entry.name,
					total: entry.duration,
					waiting: Math.round(entry.processingStart - entry.startTime),
				});
			}
		}
	}).observe({ durationThreshold: 16, type: "event" });
	if (PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")) {
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				seen.frames.push({
					at: Math.round(entry.startTime),
					scripts: entry.scripts.map((script) => ({
						by: script.invoker,
						layout: Math.round(script.forcedStyleAndLayoutDuration),
						ms: Math.round(script.duration),
						name: script.sourceFunctionName,
						url: script.sourceURL,
					})),
					style: entry.styleAndLayoutStart ? Math.round(entry.startTime + entry.duration - entry.styleAndLayoutStart) : 0,
					total: Math.round(entry.duration),
				});
			}
		}).observe({ type: "long-animation-frame" });
	}
})()`;

interface Audit {
	details?: {
		items?: { resourceType: string; transferSize: number }[];
	};
	numericValue?: number;
}
interface Report {
	audits: Record<string, Audit>;
	categories: { performance: { score: number } };
}
interface Taps {
	frames: {
		at: number;
		scripts: { by: string; layout: number; ms: number; name: string }[];
		style: number;
		total: number;
	}[];
	taps: {
		at: number;
		drawing: number;
		handlers: number;
		name: string;
		total: number;
		waiting: number;
	}[];
}
interface Speed {
	cls: number;
	fcp: number;
	image: number;
	lcp: number;
	score: number;
	script: number;
	tbt: number;
	total: number;
}

/** The middle one of the runs, so one slow run does not count. */
function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function bytes(report: Report, type: string): number {
	const items = report.audits["resource-summary"]?.details?.items ?? [];
	return items.find((item) => item.resourceType === type)?.transferSize ?? 0;
}

const nameOf = (page: string) => page.slice(1).replaceAll("/", "-") || "home";
const rowFile = (page: string) => join(folder, `${nameOf(page)}.row.md`);
const notMeasured = (page: string) =>
	`| \`${page}\` | not measured | | | | | | | | | | |`;

/** One visit to `page` with nothing in the browser's cache. `slowed`: on a
 * line and a processor held as slow as the phone's, not worked out after. */
function visit(page: string, run: number, slowed = false): Speed | null {
	const path = join(
		folder,
		`${nameOf(page)}-${slowed ? "slowed-" : ""}${run}.json`
	);
	const { status } = spawnSync(
		"npx",
		[
			"--yes",
			LIGHTHOUSE,
			`${site}${page}`,
			"--only-categories=performance",
			"--output=json",
			`--output-path=${path}`,
			"--quiet",
			...(slowed ? ["--throttling-method=devtools"] : []),
			"--chrome-flags=--headless=new --no-sandbox",
		],
		{ stdio: "inherit", timeout: 180_000 }
	);
	if (status !== 0) {
		return null;
	}
	const report = JSON.parse(readFileSync(path, "utf8")) as Report;
	const value = (audit: string) => report.audits[audit]?.numericValue ?? 0;
	return {
		cls: value("cumulative-layout-shift"),
		fcp: value("first-contentful-paint"),
		image: bytes(report, "image"),
		lcp: value("largest-contentful-paint"),
		score: report.categories.performance.score * 100,
		script: bytes(report, "script"),
		tbt: value("total-blocking-time"),
		total: bytes(report, "total"),
	};
}

/** Keeps what the taps waited for, and says it in the log. */
function tellTaps(page: string, seen: Taps) {
	writeFileSync(
		join(folder, `${nameOf(page)}-taps.json`),
		JSON.stringify(seen, null, "\t")
	);
	for (const entry of seen.taps) {
		console.log(
			`${page} ${entry.name} at ${entry.at}: ${entry.total} ms (waiting ${entry.waiting}, its own code ${entry.handlers}, until drawn ${entry.drawing})`
		);
	}
	for (const frame of seen.frames) {
		const scripts = frame.scripts
			.map((script) => `${script.by} ${script.name} ${script.ms}`)
			.join("; ");
		console.log(
			`${page} busy at ${frame.at}: ${frame.total} ms (style and drawing ${frame.style}) ${scripts}`
		);
	}
}

/** One tap on the menu button, and Back once the menu is open. False when
 * the tap came to nothing. */
async function tapMenu(phone: Phone): Promise<boolean> {
	await phone.tap(MENU, "Menu");
	for (let waited = 0; waited < LOST_MS; waited += ANSWER_MS) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until the menu is open.
		await sleep(ANSWER_MS);
		if (await phone.read<boolean>(`Boolean(${MENU_OPEN})`)) {
			// Only an open menu takes Back; without one it would leave the site.
			await phone.back();
			await sleep(ANSWER_MS);
			return true;
		}
	}
	return false;
}

const LOST = "nothing opened";
interface Answers {
	/** The tap while the page still loads: its answer in ms, or LOST. */
	early: number | typeof LOST;
	/** The slowest answer on the loaded page. */
	loaded: number;
}

/** The slowest answers to a tap on `page`: the menu opens and goes away
 * again. Null when the page could not be tapped. */
async function slowestTaps(page: string): Promise<Answers | null> {
	const phone = await startPhone({
		...PHONE,
		mobile: true,
		slower: PHONE_SLOWER,
	});
	try {
		await phone.open(`${site}${page}`);
		await phone.until(MENU, "the menu button");
		await phone.read(WATCH_TAPS);
		const opened = await tapMenu(phone);
		const loadedAt = await phone.read<number>("performance.now()");
		for (let i = 0; i < 2; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: one finger, one tap at a time.
			if (!(await tapMenu(phone))) {
				throw new Error("the menu never opened on the loaded page");
			}
		}
		const seen = await phone.read<Taps>("window.tapsSeen");
		tellTaps(page, seen);
		// No entry: every answer was drawn within 16 ms.
		const slowest = (taps: Taps["taps"]) =>
			Math.max(16, ...taps.map((entry) => entry.total));
		return {
			early: opened
				? slowest(seen.taps.filter((entry) => entry.at < loadedAt))
				: LOST,
			loaded: slowest(seen.taps.filter((entry) => entry.at >= loadedAt)),
		};
	} catch (error) {
		console.error(`${page}: ${String(error)}`);
		return null;
	} finally {
		phone.close();
	}
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const kilobytes = (size: number) => `${Math.round(size / 1024)} KB`;

/** Measures `page` and writes its row of the table. */
async function measure(page: string) {
	mkdirSync(folder, { recursive: true });
	const visits: Speed[] = [];
	const seen: number[] = [];
	for (let run = 1; run <= RUNS && !TAPS_ONLY; run += 1) {
		const speed = visit(page, run);
		if (speed) {
			visits.push(speed);
		}
		const slowed = visit(page, run, true);
		if (slowed) {
			seen.push(slowed.lcp);
		}
	}
	const taps = await slowestTaps(page);
	const middle = (key: keyof Speed) =>
		median(visits.map((entry) => entry[key]));
	const answer = taps ? `${Math.round(taps.loaded)} ms` : "not measured";
	const early =
		typeof taps?.early === "number"
			? `${Math.round(taps.early)} ms`
			: (taps?.early ?? "not measured");
	const row =
		visits.length === 0
			? `| \`${page}\` | not measured | | | | | | ${answer} | ${early} | | | |`
			: `| \`${page}\` | ${Math.round(middle("score"))} | ${seconds(middle("fcp"))} | ${seconds(middle("lcp"))} | ${seen.length === 0 ? "not measured" : seconds(median(seen))} | ${Math.round(middle("tbt"))} ms | ${middle("cls").toFixed(3)} | ${answer} | ${early} | ${kilobytes(middle("script"))} | ${kilobytes(middle("image"))} | ${kilobytes(middle("total"))} |`;
	writeFileSync(rowFile(page), `${row}\n`);
	console.log(row);
}

/** Joins the rows in the folder into one table, in the order of PAGES. */
function writeTable() {
	mkdirSync(folder, { recursive: true });
	const rows = PAGES.map((page) =>
		existsSync(rowFile(page))
			? readFileSync(rowFile(page), "utf8").trim()
			: notMeasured(page)
	);
	const table = `${[
		"| Page | Score | FCP | LCP | LCP seen | TBT | CLS | INP (menu) | Early tap | JavaScript | Images | Everything |",
		"| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
		...rows,
	].join("\n")}\n`;
	writeFileSync(join(folder, "table.md"), table);
	console.log(table);
}

if (first === "--pages") {
	console.log(
		JSON.stringify(PAGES.map((page) => ({ name: nameOf(page), page })))
	);
} else if (first && second === "--table") {
	writeTable();
} else if (first && PAGES.includes(second)) {
	await measure(second);
} else {
	console.error("Usage: see the top of tools/site-speed.ts");
	process.exit(1);
}
