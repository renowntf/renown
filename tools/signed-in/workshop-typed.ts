// What the mission editor says about what a merc types: a blocked word, also
// when the answer to its save gets lost, a map without the squad's entrance,
// and a name of only spaces. On a desktop and on a phone, on the live site;
// report.txt has a line for each. The blocked word is in no line or picture.
//
//   gh workflow run signed-in.yml -f check=workshop-typed

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";

import { CHAT_BLOCKLIST } from "../../apps/server/src/chat/chat-blocklist";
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
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const SETTLE_MS = 3000;
const MAKER = "/api/renown/mission-maker";
const MASKED = /^Night \*+ shift$/;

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

const dropdown = (page: Page, label: string) =>
	page
		.locator(".tf-drop")
		.filter({ has: page.getByText(label, { exact: true }) })
		.first();
const shown = async (drop: Locator) =>
	(await drop.locator(".tf-drop__value").innerText()).trim();

/** Picks a row of a dropdown: its list on a desktop, its drawer on a phone. */
async function pick(page: Page, label: string, row: RegExp) {
	const box = dropdown(page, label).locator(".tf-drop__box");
	await box.scrollIntoViewIfNeeded();
	await box.click();
	await page
		.locator("[role=option], [role=menuitemradio]")
		.filter({ hasText: row })
		.first()
		.click();
	await page.waitForTimeout(500);
	return shown(dropdown(page, label));
}

async function typing(where: string, size: Screen, merc: Merc) {
	const context = await openScreen(
		browser,
		size,
		size.width < 600 ? "light" : "dark"
	);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, 0);
	const page = await signIn(context, merc);
	await page.goto(`${SITE}/workshop`, { timeout: PAGE_MS });
	await page.getByRole("button", { name: "Make a mission" }).click();
	const name = page.getByPlaceholder("Such as Decoy Disaster");
	await name.waitFor();
	const api = `${MAKER}/${page.url().split("/").at(-1)}`;
	const stored = async () =>
		(await ask<{ mission: { title: string } }>(page, api)).mission.title;
	const told = async () =>
		(await page.locator(".ws-save").innerText()).trim();
	const picture = (label: string) =>
		page.screenshot({ path: join(folder, `${where}-${label}.png`) });

	// Only spaces, then a name.
	await name.fill("     ");
	await page.waitForTimeout(500);
	const missing = page.getByText("Give the mission a name of at least 3");
	const asks = await missing.count();
	const share = page.getByRole("button", { name: "Share the mission" });
	const offered = await share.count();
	if (asks > 0) {
		await missing.first().scrollIntoViewIfNeeded();
	}
	await picture("1-spaces");
	await name.fill("Night shift");
	await share.waitFor();
	check(
		asks > 0 && offered === 0,
		`${where}: a name of five spaces ${asks > 0 ? "is asked for" : "counts"}, and Share is ${offered ? "offered" : "not there until a real name"}`
	);

	// An entrance, another map, then Undo. A change made in between stays.
	const home = await pick(page, "Map", /Coal ?town/i);
	const entrance = await pick(page, "Entrance", /Invasion/);
	const away = await pick(page, "Map", /Mannworks/i);
	const lost = page.getByText("the usual entrance now");
	await lost.waitFor().catch(() => picture("2-no-word"));
	const said = (await lost.innerText()).trim();
	await picture("2-another-map");
	const usual = await shown(dropdown(page, "Entrance"));
	const undo = page.getByRole("button", { exact: true, name: "Undo" });
	await undo.hover();
	await name.fill("Night shift two");
	await undo.dispatchEvent("click");
	await page.waitForTimeout(500);
	const map = await shown(dropdown(page, "Map"));
	const back = await shown(dropdown(page, "Entrance"));
	await picture("3-undone");
	check(
		map === home &&
			back === entrance &&
			/^usual/i.test(usual) &&
			(await name.inputValue()) === "Night shift two",
		`${where}: ${home} to ${away} says "${said}" (the squad: "${usual}"), and Undo brings back ${map} with "${back}" and keeps the name typed since`
	);

	// A blocked word, and its save's answer lost on the way.
	const [blocked] = CHAT_BLOCKLIST;
	await page.waitForTimeout(SETTLE_MS);
	await spoil(page, api, "lose");
	await name.fill(`Night ${blocked?.word} shift`);
	await page.waitForTimeout(SETTLE_MS);
	const during = await told();
	await spoil(page, api, null);
	await page
		.getByText("Saved", { exact: true })
		.waitFor()
		.catch(() => undefined);
	const after = await told();
	const kept = await stored();
	const note = await page
		.getByText("Blocked words are saved as ***", { exact: true })
		.count();
	check(
		note === 1 && after === "Saved" && MASKED.test(kept),
		`${where}: with a blocked word the page ${note === 1 ? "says it is saved as ***" : "says nothing"}, the API has "${MASKED.test(kept) ? kept : "something else"}", and after a lost answer it says "${during}", then "${after}"`
	);
	await page.getByLabel("What is it like?").fill("Changed after that");
	await page.waitForTimeout(SETTLE_MS);
	check(
		(await told()) === "Saved" &&
			JSON.stringify(await ask(page, api)).includes("Changed after that"),
		`${where}: the next change says "${await told()}"`
	);
	await context.close();
}

const visits = await Promise.allSettled([
	typing("desktop", DESKTOP, stack.merc(1, "Test Merc 1")),
	typing("phone", PHONE, stack.merc(2, "Test Merc 2")),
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
