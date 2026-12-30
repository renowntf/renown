// Contracts and the searches: the Daily duty card for a visitor, after a
// failed answer and over the change of day, weapon mastery after a failed
// answer, words typed another way, and a docs search without an answer. On a
// desktop and on a phone, on the live site; report.txt has a line for each.
//
//   gh workflow run signed-in.yml -f check=duty-search

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";

import {
	ask,
	DESKTOP,
	openBrowser,
	openScreen,
	PHONE,
	type Screen,
	signIn,
} from "./browser";
import { spoil, spoiler } from "./spoil";
import { API, type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const DOCS = "https://docs.renown.tf";
const PAGE_MS = 45_000;
const DUTY = "/api/renown/daily-duty";
const WEAPONS = "/api/renown/weapons";
/** Ten seconds before a day ends. */
const LATE = new Date("2026-12-30T23:59:50Z");

const lines: string[] = [];
let failed = 0;
function check(ok: boolean, line: string) {
	const text = `${ok ? "ok" : "FAILED"}: ${line}`;
	lines.push(text);
	console.log(text);
	failed += ok ? 0 : 1;
}

const stack = await startStack();
const browser = await openBrowser(stack);

const open = async (page: Page, path: string) => {
	// Another hash alone would not load the page again.
	await page.goto("about:blank");
	await page.goto(path, { timeout: PAGE_MS });
};
const picture = (page: Page, name: string) =>
	page.screenshot({ path: join(folder, `${name}.png`) });
const retryIn = (page: Page, label: string) =>
	page
		.getByRole("region", { exact: true, name: label })
		.getByRole("button", { exact: true, name: "Try again" });

async function newContext(size: Screen): Promise<BrowserContext> {
	const theme = size.width < 600 ? "light" : "dark";
	const context = await openScreen(browser, size, theme);
	context.setDefaultTimeout(PAGE_MS);
	return context;
}

async function visitor(where: string, size: Screen) {
	const context = await newContext(size);
	const page = await context.newPage();
	await open(page, `${SITE}/contracts#daily-duty`);
	const card = page.locator("#daily-duty");
	await card.getByText("Report 3 days in a row").waitFor();
	const words = await card.innerText();
	check(
		!/\d+ of \d+ days/.test(words),
		`${where}: a visitor reads what the days pay, with no progress`
	);
	await picture(page, `${where}-1-visitor`);

	await open(page, `${SITE}/contracts#missions`);
	const box = page.getByLabel("Find a mission", { exact: true });
	const count = async (typed: string) => {
		await box.fill(typed);
		await page.waitForTimeout(500);
		const heading = await page
			.locator('[data-testid="contracker-shell"]')
			.getByText(/\d+ of \d+ missions/i)
			.first()
			.innerText();
		return Number.parseInt(heading, 10);
	};
	const counts: number[] = [];
	for (const typed of ["coal town", "coaltown", "mvm_coaltown", "town coal"]) {
		counts.push(await count(typed));
	}
	check(
		(counts[0] ?? 0) > 0 && new Set(counts).size === 1,
		`${where}: Coal Town typed in four ways finds ${counts.join(", ")} missions`
	);
	await picture(page, `${where}-2-search`);

	const docs = await context.newPage();
	let away = false;
	await docs.route("**/api/search**", (route) =>
		away ? route.fulfill({ body: "{}", status: 503 }) : route.continue()
	);
	await docs.goto(`${DOCS}/docs`, { timeout: PAGE_MS });
	await docs.waitForLoadState("networkidle");
	await docs.keyboard.press("Control+k");
	const dialog = docs.getByRole("dialog");
	const typed = dialog.getByRole("textbox").or(dialog.getByRole("combobox"));
	await typed.first().fill("blitz");
	await dialog.getByText(/blitz/i).first().waitFor();
	away = true;
	await typed.first().fill("gauntlet");
	const alert = dialog.getByRole("alert");
	await alert.waitFor();
	const old = await dialog.getByText(/blitz/i).count();
	// The list grows to its height first.
	await docs.waitForTimeout(1000);
	await picture(docs, `${where}-3-docs`);
	away = false;
	await alert.getByRole("button", { name: "Try again" }).click();
	await dialog
		.getByText(/gauntlet/i)
		.first()
		.waitFor();
	check(
		old === 0,
		`${where}: a docs search with no answer says so, shows ${old} hits of the word before, and Try again finds the new word`
	);
	await context.close();
}

async function member(where: string, size: Screen, merc: Merc) {
	const context = await newContext(size);
	await context.addInitScript(spoiler, 0);
	const page = await signIn(context, merc);
	await ask(page, DUTY, {});

	const tries: [string, string, string, string][] = [
		[DUTY, "#daily-duty", "Daily duty", "Could not load your time card"],
		[WEAPONS, "#mastery", "Weapon mastery", "Could not load weapon mastery"],
	];
	for (const [path, hash, label, words] of tries) {
		await page.goto(`${SITE}/contracts`, { timeout: PAGE_MS });
		await spoil(page, path, "fail");
		await open(page, `${SITE}/contracts${hash}`);
		await page.getByText(words).waitFor();
		await page.reload();
		try {
			await page.getByText(words).waitFor();
		} finally {
			await picture(page, `${where}-4-${hash.slice(1)}-failed`);
		}
		await spoil(page, path, null);
		await retryIn(page, label).click();
		await page.getByText(words).waitFor({ state: "detached" });
		check(true, `${where}: "${words}", and Try again brings it back`);
	}
	await context.close();

	// The page's clock stands just before the end of a day; the answers are
	// made up, one for each side of midnight.
	const late = await newContext(size);
	await late.clock.install({ time: LATE });
	const night = await signIn(late, merc);
	let asked = 0;
	let turned = false;
	await night.route(`${API}${DUTY}`, async (route) => {
		asked += 1;
		await route.fulfill({
			body: JSON.stringify({
				best: 3,
				boostUntil: null,
				rerolls: 0,
				slips: 0,
				streak: 3,
				today: !turned,
				todayBy: turned ? null : "site",
				total: 3,
			}),
			contentType: "application/json",
			headers: {
				"access-control-allow-credentials": "true",
				"access-control-allow-origin": SITE,
			},
		});
	});
	await night.clock.setSystemTime(LATE);
	await open(night, `${SITE}/contracts#daily-duty`);
	const card = night.locator("#daily-duty");
	await card.getByText("Punched for today").first().waitFor();
	const before = asked;
	turned = true;
	await night.clock.fastForward(60_000);
	await card
		.getByRole("button", { name: /punch in/i })
		.first()
		.waitFor();
	await picture(night, `${where}-5-new-day`);
	check(
		asked > before && (await card.getByText("Punched for today").count()) === 0,
		`${where}: a card left open over midnight offers the new punch`
	);
	await late.close();
}

const visits = await Promise.allSettled([
	visitor("desktop", DESKTOP),
	visitor("phone", PHONE),
	member("desktop", DESKTOP, stack.merc(1, "Test Merc 1")),
	member("phone", PHONE, stack.merc(2, "Test Merc 2")),
]);
for (const { reason, status } of visits as PromiseRejectedResult[]) {
	if (status === "rejected") {
		check(false, `the check broke off: ${reason}`);
	}
}
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(failed === 0 ? 0 : 1);
