// Does what a merc picks on a page stay picked? On each page this presses one
// button of every group of choices and fills the open text fields, then goes
// to another page and Back, and then reloads. report.txt lists what each step
// lost. Not every loss is a bug: a picked row may well start over.
//
//   gh workflow run signed-in.yml -f check=choices

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { ask, DESKTOP, openBrowser, openScreen, signIn } from "./browser";
import { SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const SETTLE_MS = 3500;
const PRESS_MS = 500;
const DRAFT = "A test draft";

/** Two halves, side by side: each has its own merc. */
const HALVES = [
	["/", "/items", "/loadout", "/contracts", "/pass", "/mann-co"],
	[
		"/account",
		"/account/history",
		"/account/tickets",
		"/pick",
		"/private",
		"/apply",
		"/creators/submit",
		"/report",
		"/support",
	],
];

/** In the page: every choice and what it says now. With `press`, one choice
 * of every group that is off is pressed first. */
function choices(press: { draft: string; pause: number } | null) {
	const shown = (node: Element) =>
		node.checkVisibility({ visibilityProperty: true }) &&
		!(node as HTMLButtonElement).disabled;
	const nameOf = (node: Element) =>
		(
			node.getAttribute("aria-label") ||
			node.textContent ||
			node.id ||
			(node as HTMLInputElement).name ||
			"?"
		)
			.trim()
			.replace(/\s+/g, " ")
			.slice(0, 50);
	const toggles = () =>
		[
			...document.querySelectorAll(
				"[aria-pressed],[role=switch],input[type=checkbox],[role=radio],[role=tab]"
			),
		].filter(shown);
	const isOn = (node: Element) =>
		(node as HTMLInputElement).checked === true ||
		["aria-pressed", "aria-checked", "aria-selected"].some(
			(name) => node.getAttribute(name) === "true"
		);
	const fields = () =>
		[
			...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
				"input[type=text],input:not([type]),textarea,select"
			),
		].filter(shown);
	const read = () => {
		const said: Record<string, string> = {};
		for (const node of toggles()) {
			said[`choice "${nameOf(node)}"`] = isOn(node) ? "on" : "off";
		}
		for (const node of fields()) {
			said[`field "${nameOf(node)}"`] = node.value;
		}
		return said;
	};
	if (!press) {
		return Promise.resolve({ pressed: [], said: read() });
	}
	const pressed: string[] = [];
	return (async () => {
		const groups = new Set<Element | null>();
		for (const node of toggles()) {
			const group =
				node.closest("[role=group],[role=tablist],[role=radiogroup]") ??
				node.parentElement;
			if (groups.has(group) || isOn(node) || !node.isConnected) {
				continue;
			}
			groups.add(group);
			pressed.push(nameOf(node));
			(node as HTMLElement).click();
			// biome-ignore lint/performance/noAwaitInLoops: one press at a time.
			await new Promise((done) => setTimeout(done, press.pause));
		}
		for (const node of fields()) {
			if (node instanceof HTMLSelectElement || node.value) {
				continue;
			}
			const kind =
				node instanceof HTMLTextAreaElement
					? HTMLTextAreaElement
					: HTMLInputElement;
			Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(
				node,
				press.draft
			);
			node.dispatchEvent(new Event("input", { bubbles: true }));
			pressed.push(`text in ${nameOf(node)}`);
		}
		await new Promise((done) => setTimeout(done, press.pause * 3));
		return { pressed, said: read() };
	})();
}

function lost(before: Record<string, string>, after: Record<string, string>) {
	return Object.entries(before)
		.filter(([name, value]) => after[name] !== value)
		.map(([name, value]) => `${name} was ${value}, is ${after[name] ?? "gone"}`);
}

async function check(page: Page, path: string, say: (line: string) => void) {
	const at = `${path.slice(1).replaceAll("/", "-") || "lobby"}`;
	await page.goto(`${SITE}${path}`, { timeout: PAGE_MS });
	await page.waitForTimeout(SETTLE_MS);
	const first = await page.evaluate(choices, {
		draft: DRAFT,
		pause: PRESS_MS,
	});
	say(`${path}: pressed ${JSON.stringify(first.pressed)}`);
	await page.screenshot({ path: join(folder, `${at}-1-picked.png`) });
	const settled = new URL(page.url()).pathname;
	if (settled !== path) {
		say(`  a press led to ${settled}`);
	}
	// By a link of the site, as a merc leaves; by address where there is none.
	const link = page
		.locator(`a[href^="/"]:not([href^="${path}"]):not([target])`)
		.filter({ visible: true })
		.first();
	await link.click({ timeout: 5000 }).catch(async () => {
		await page.goto(`${SITE}/rules`, { timeout: PAGE_MS });
	});
	await page.waitForTimeout(SETTLE_MS);
	const away = page.url().replace(SITE, "");
	await page.goBack({ timeout: PAGE_MS });
	await page.waitForTimeout(SETTLE_MS);
	const back = await page.evaluate(choices, null);
	say(`  after ${away} and Back, at ${page.url().replace(SITE, "")}:`);
	for (const line of lost(first.said, back.said)) {
		say(`    LOST ${line}`);
	}
	await page.screenshot({ path: join(folder, `${at}-2-back.png`) });
	await page.reload({ timeout: PAGE_MS });
	await page.waitForTimeout(SETTLE_MS);
	const again = await page.evaluate(choices, null);
	say("  after a reload:");
	for (const line of lost(back.said, again.said)) {
		say(`    LOST ${line}`);
	}
	await page.screenshot({ path: join(folder, `${at}-3-reloaded.png`) });
}

const stack = await startStack();
const browser = await openBrowser(stack);

async function run(pages: string[], number: number): Promise<string[]> {
	const lines: string[] = [];
	const say = (line: string) => {
		lines.push(line);
		console.log(line);
	};
	const context = await openScreen(browser, DESKTOP);
	await context.addInitScript(() => {
		try {
			localStorage.setItem("renown:low-perf", "on");
		} catch {
			// A frame without storage.
		}
	});
	const page = await signIn(context, stack.merc(number, "Test Merc One"));
	await ask(page, "/api/renown/party/create", {});
	for (const path of pages) {
		// biome-ignore lint/performance/noAwaitInLoops: one page at a time.
		await check(page, path, say).catch((error: Error) =>
			say(`${path}: FAILED ${error.message.split("\n")[0]}`)
		);
	}
	return lines;
}

const reports = await Promise.all(
	HALVES.map((pages, index) => run(pages, index + 1))
);
writeFileSync(join(folder, "report.txt"), `${reports.flat().join("\n")}\n`);
await browser.close();
stack.close();
process.exit();
