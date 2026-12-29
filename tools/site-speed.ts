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
// (INP) comes from real taps in a Chrome slowed down four times.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sleep } from "bun";
import { PHONE, startPhone } from "./phone-browser";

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
];
const MENU = `document.querySelector('[data-testid="system-menu-button"]')`;
/** Time for an answer to a tap to be drawn and written down. */
const ANSWER_MS = 1500;
/** How much slower than the runner a mid-range phone is, as in Lighthouse. */
const PHONE_SLOWER = 4;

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
	`| \`${page}\` | not measured | | | | | | | | | |`;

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

/** The slowest answer to a tap on `page`: the menu opens and goes away
 * again, twice. Null when the page could not be tapped. */
async function slowestTap(page: string): Promise<number | null> {
	const phone = await startPhone({
		...PHONE,
		mobile: true,
		slower: PHONE_SLOWER,
	});
	try {
		await phone.open(`${site}${page}`);
		await phone.until(MENU, "the menu button");
		await phone.read(
			`new PerformanceObserver((list) => { for (const entry of list.getEntries()) { if (entry.interactionId) { window.slowestTap = Math.max(window.slowestTap ?? 0, entry.duration); } } }).observe({ type: "event", durationThreshold: 16 })`
		);
		for (let i = 0; i < 2; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: one finger, one tap at a time.
			await phone.tap(MENU, "Menu");
			await sleep(ANSWER_MS);
			await phone.back();
			await sleep(ANSWER_MS);
		}
		// No entry: every answer was drawn within 16 ms.
		return await phone.read<number>("window.slowestTap ?? 16");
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
	for (let run = 1; run <= RUNS; run += 1) {
		const speed = visit(page, run);
		if (speed) {
			visits.push(speed);
		}
		const slowed = visit(page, run, true);
		if (slowed) {
			seen.push(slowed.lcp);
		}
	}
	const tap = await slowestTap(page);
	const middle = (key: keyof Speed) =>
		median(visits.map((entry) => entry[key]));
	const row =
		visits.length === 0
			? notMeasured(page)
			: `| \`${page}\` | ${Math.round(middle("score"))} | ${seconds(middle("fcp"))} | ${seconds(middle("lcp"))} | ${seen.length === 0 ? "not measured" : seconds(median(seen))} | ${Math.round(middle("tbt"))} ms | ${middle("cls").toFixed(3)} | ${tap === null ? "not measured" : `${Math.round(tap)} ms`} | ${kilobytes(middle("script"))} | ${kilobytes(middle("image"))} | ${kilobytes(middle("total"))} |`;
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
		"| Page | Score | FCP | LCP | LCP seen | TBT | CLS | INP (menu) | JavaScript | Images | Everything |",
		"| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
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
