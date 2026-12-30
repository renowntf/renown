// Every signed-in page of the live site with a made-up merc in a party: at a
// desk, on an iPad and on a phone, light and dark. A picture of each page and
// panel, and in report.txt what a picture does not say: errors, refused
// requests, broken images, a page wider than its screen, and what stays on
// the device after signing out.
//
//   gh workflow run signed-in.yml -f check=tour

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";

import { isCounter } from "../site-shots-counters.mjs";
import { look, stamp, stillLoading } from "../site-shots-look.mjs";
import {
	ask,
	DESKTOP,
	openBrowser,
	openScreen,
	PHONE,
	signIn,
	TABLET,
} from "./browser";
import { type AsMerc, type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const screen = (process.argv[3] ?? "desktop") as keyof typeof SCREENS;
const PAGE_MS = 45_000;
const QUIET_MS = 1200;
const LOADED_MS = 12_000;

const PAGES = [
	"/",
	"/play",
	"/items",
	"/loadout",
	"/contracts",
	"/pass",
	"/mann-co",
	"/match",
	"/live",
	"/event",
	"/pick",
	"/enlist",
	"/private",
	"/account",
	"/account/history",
	"/account/security",
	"/account/discord",
	"/account/tickets",
	"/support",
	"/report",
	"/apply",
	"/creators",
	"/creators/submit",
	"/workshop",
];

/** What opens over the lobby, by the button that opens it. */
const PANELS: readonly [name: string, button: string][] = [
	["inbox", ".nt-bell__button"],
	["menu", "[data-testid=system-menu-button]"],
	["chat", "[data-testid=chat-button]"],
	["friends", ".lb-squad button:has-text('Invite')"],
];

const SCREENS = { desktop: DESKTOP, ipad: TABLET, phone: PHONE };

/** Notes a line for the report. */
type Say = (line: string) => void;

/** Collects what goes wrong in a page until it is asked. */
function listen(page: Page): () => string[] {
	let found: string[] = [];
	page.on("pageerror", (error) => found.push(`error: ${error.message}`));
	page.on("console", (message) => {
		if (message.type() === "error" && !isCounter(message.location().url)) {
			found.push(`console: ${message.text().slice(0, 300)}`);
		}
	});
	page.on("response", (response) => {
		if (response.status() >= 400) {
			const { method, url } = {
				method: response.request().method(),
				url: response.url(),
			};
			found.push(`${response.status()} ${method} ${url.slice(0, 160)}`);
		}
	});
	return () => {
		const said = [...new Set(found)];
		found = [];
		return said;
	};
}

async function picture(
	page: Page,
	name: string,
	whole: boolean,
	say: Say
) {
	await page
		.waitForFunction(`(${stillLoading})() === 0`, undefined, {
			timeout: LOADED_MS,
		})
		.catch(() => say(`${name}: still loading after ${LOADED_MS / 1000} s`));
	await page.waitForTimeout(QUIET_MS);
	const seen = await page.evaluate(look);
	const { brokenImages, headings, sideways, small, tiny, unnamed } = seen;
	say(`${name}: ${page.url().replace(SITE, "")} ${JSON.stringify(headings)}`);
	for (const [title, list] of Object.entries({
		"broken images": brokenImages,
		"no name": unnamed,
		"small targets": small,
		"small text": tiny,
	})) {
		if (list.length > 0) {
			say(`  ${title}: ${list.join(" | ")}`);
		}
	}
	if (sideways > 0) {
		say(`  WIDER than the screen by ${sideways}px`);
	}
	await page.evaluate(stamp);
	await page.screenshot({
		fullPage: whole,
		path: join(folder, `${name}.jpg`),
		quality: 70,
		timeout: PAGE_MS,
		type: "jpeg",
	});
}

/** What the device still holds of the mercs, by the names of the keys. */
async function kept(page: Page, merc: Merc): Promise<string[]> {
	return await page.evaluate(
		(id) =>
			Object.entries({ ...localStorage })
				.filter(([key, value]) => key.includes(id) || value.includes(id))
				.map(([key, value]) => `${key} (${value.length} characters)`),
		merc.userId
	);
}

async function tour(
	context: BrowserContext,
	merc: Merc,
	friend: AsMerc,
	tag: string,
	say: Say
) {
	const page = await signIn(context, merc);
	const wrong = listen(page);
	const step = async (name: string, run: () => Promise<void>) => {
		await run().catch((error: Error) =>
			say(`${name}: FAILED ${error.message.split("\n")[0]}`)
		);
		for (const line of wrong()) {
			say(`  ${line}`);
		}
	};
	const { party } = await ask<{ party: { code: string } }>(
		page,
		"/api/renown/party/create",
		{}
	);
	await friend("/api/renown/party/join", { code: party.code });
	for (const path of PAGES) {
		const name = `${tag}-${path.slice(1).replaceAll("/", "-") || "lobby"}`;
		// biome-ignore lint/performance/noAwaitInLoops: one page at a time.
		await step(name, async () => {
			await page.goto(`${SITE}${path}`, { timeout: PAGE_MS });
			await picture(page, name, true, say);
		});
	}
	for (const [panel, button] of PANELS) {
		const name = `${tag}-panel-${panel}`;
		// biome-ignore lint/performance/noAwaitInLoops: one panel at a time.
		await step(name, async () => {
			await page.goto(SITE, { timeout: PAGE_MS });
			await page.waitForTimeout(QUIET_MS * 2);
			await page
				.locator(button)
				.filter({ visible: true })
				.first()
				.click({ timeout: LOADED_MS });
			await picture(page, name, false, say);
		});
	}
	await step(`${tag}-sign-out`, async () => {
		await page.goto(`${SITE}/account`, { timeout: PAGE_MS });
		const out = page.getByRole("button", { exact: true, name: "Sign out" });
		await out.last().waitFor({ timeout: PAGE_MS });
		say(`${tag}: before signing out: ${(await kept(page, merc)).join(", ")}`);
		await out.last().click();
		await page.waitForURL(`${SITE}/`, { timeout: PAGE_MS });
		await page.waitForTimeout(QUIET_MS * 3);
		const left = await kept(page, merc);
		say(`${tag}: after signing out: ${left.join(", ") || "nothing"}`);
		await picture(page, `${tag}-signed-out`, false, say);
	});
}

const stack = await startStack();
const browser = await openBrowser(stack);

/** One merc's whole tour in one theme, and its lines for the report. */
async function run(theme: "dark" | "light", number: number): Promise<string[]> {
	const lines: string[] = [];
	const say: Say = (line) => {
		lines.push(line);
		console.log(line);
	};
	try {
		const merc = stack.merc(number, "Test Merc One");
		const other = stack.merc(number + 1, "Test Merc Two");
		const report = await stack.sync(merc, {
			playerClass: "heavy",
			run: {
				classId: "heavy",
				completed: true,
				damage: 91_250,
				ducksEarned: 3,
				durationSeconds: 1260,
				healing: 0,
				missionId: "mvm_decoy_advanced",
				robots: 212,
				runId: `tour-${number}-${Date.now()}`,
				stars: 3,
				wave: 8,
				waveStars: [],
			},
		});
		say(`${screen} ${theme}: run report ${report.status}`);
		const context = await openScreen(browser, SCREENS[screen], theme);
		// Without the 3D scenes: this looks at pages, look.ts at mercs.
		await context.addInitScript(() => {
			try {
				localStorage.setItem("renown:low-perf", "on");
			} catch {
				// A frame without storage.
			}
		});
		await tour(
			context,
			merc,
			await stack.away(other),
			`${screen}-${theme}`,
			say
		);
	} catch (error) {
		process.exitCode = 1;
		say(`FAILED: ${(error as Error).stack}`);
	}
	return lines;
}

const reports = await Promise.all([run("dark", 1), run("light", 3)]);
writeFileSync(join(folder, "report.txt"), `${reports.flat().join("\n")}\n`);
await browser.close();
stack.close();
process.exit();
