// What a merc makes, kept: a mission in the Workshop while they type, undo
// and get signed out, and their taunt bar when a save fails or another merc
// signs in after them. On a desktop and on a phone, on the live site;
// report.txt has a line for each.
//
//   gh workflow run signed-in.yml -f check=workshop

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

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
const TAUNTS = "/cosmetics/taunts";
const TF_LOADOUT = "/loadout/me";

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

const picture = (page: Page, name: string) =>
	page.screenshot({ path: join(folder, `${name}.png`) });

async function openVisit(size: Screen) {
	const theme = size.width < 600 ? "light" : "dark";
	const context = await openScreen(browser, size, theme);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, 0);
	return context;
}

async function addRobot(page: Page) {
	await page.getByRole("button", { exact: true, name: "Add a squad" }).click();
	await page.locator(".ws-pick__robot").nth(1).click();
	await page.waitForTimeout(500);
}

/** A mission: typed numbers, Undo, and a sign-out in the middle of it. */
async function making(where: string, size: Screen, merc: Merc) {
	const context = await openVisit(size);
	const page = await signIn(context, merc);
	await page.goto(`${SITE}/workshop`, { timeout: PAGE_MS });
	await page.getByRole("button", { name: "Make a mission" }).click();
	const together = page.getByLabel("Walk in together").first();
	await together.waitFor();

	// One key at a time, as a merc types.
	const had = await together.inputValue();
	const most = page.getByLabel("On the map at once").first();
	await most.click();
	await most.press("ControlOrMeta+a");
	await most.pressSequentially("12", { delay: 150 });
	await most.blur();
	const has = await together.inputValue();
	await picture(page, `${where}-1-typed`);
	check(
		has === had && (await most.inputValue()) === "12",
		`${where}: 12 typed into "On the map at once", and "Walk in together" went from ${had} to ${has}`
	);

	// A squad removed, then a name typed, then Undo.
	await addRobot(page);
	await page
		.locator(".ws-squad")
		.first()
		.getByRole("button", { exact: true, name: "Remove" })
		.click();
	// The pointer on the notice keeps it on screen; this browser is slow.
	const undo = page.getByRole("button", { exact: true, name: "Undo" });
	await undo.hover();
	const name = page.getByLabel("Name", { exact: true });
	await name.fill("Typed after");
	await undo.dispatchEvent("click");
	await page.waitForTimeout(500);
	const squads = await page.locator(".ws-squad").count();
	const title = await name.inputValue();
	await picture(page, `${where}-2-undone`);
	check(
		squads === 2 && title === "Typed after",
		`${where}: Undo brought the squad back (${squads} squads), and the name typed in between is "${title}"`
	);

	// Signed out in the middle: the words stay, and save after a sign-in in
	// another tab.
	await page.waitForTimeout(SETTLE_MS);
	const words = "Written while signed out";
	await context.clearCookies();
	await page.getByLabel("What is it like?").fill(words);
	await page.waitForTimeout(SETTLE_MS);
	const told = (await page.locator(".ws-save").innerText()).trim();
	await page.locator(".ws-save").scrollIntoViewIfNeeded();
	await picture(page, `${where}-3-signed-out`);
	const other = await signIn(context, merc);
	await page.bringToFront();
	const saved = await page
		.getByText("Saved", { exact: true })
		.waitFor({ timeout: PAGE_MS })
		.then(() => true)
		.catch(() => false);
	const id = page.url().split("/").at(-1);
	const kept = await ask<{ mission: { description: string } }>(
		other,
		`/api/renown/mission-maker/${id}`
	);
	await picture(page, `${where}-4-signed-in-again`);
	check(
		saved && JSON.stringify(kept).includes(words),
		`${where}: signed out it says "${told}", and after a sign-in in another tab the words ${saved ? "saved" : "did not save"}`
	);
	await context.close();
}

async function openTaunts(page: Page) {
	await page.goto("about:blank");
	await page.goto(`${SITE}/loadout#taunts`, { timeout: PAGE_MS });
	await page.locator(".lt-slots button").first().waitFor();
	await page.waitForTimeout(SETTLE_MS);
}

/** The slot, from 1, the free taunt is in. */
async function slotOf(page: Page): Promise<number> {
	const taken = page.locator(".lt-slots button");
	const marks = await taken.evaluateAll((buttons) =>
		buttons.map((button) => button.getAttribute("aria-pressed") === "true")
	);
	return marks.indexOf(true) + 1;
}

async function put(page: Page, slot: number): Promise<string> {
	await page
		.locator(".lt-slots button")
		.nth(slot - 1)
		.click();
	await page.waitForTimeout(SETTLE_MS);
	return (await page.locator(".lt-detail .st-said").innerText()).trim();
}

/** The taunt bar: a save that fails, and the next merc in this browser. */
async function taunting(where: string, size: Screen, one: Merc, two: Merc) {
	const context = await openVisit(size);
	const page = await signIn(context, one);
	await openTaunts(page);
	await put(page, 2);
	await spoil(page, TAUNTS, "fail");
	const told = await put(page, 4);
	await picture(page, `${where}-5-taunt-not-saved`);
	await spoil(page, TAUNTS, null);
	await openTaunts(page);
	const slot = await slotOf(page);
	check(
		slot === 4 && !told.includes("is in slot"),
		`${where}: a taunt put in slot 4 while the API was away says "${told}", and is in slot ${slot} on the next visit`
	);

	// The TF2 loadout does not load: there is a way to ask again.
	await spoil(page, TF_LOADOUT, "fail");
	await page.goto("about:blank");
	await page.goto(`${SITE}/loadout`, { timeout: PAGE_MS });
	const again = page
		.locator(".ld-stage")
		.getByRole("button", { exact: true, name: "Try again" });
	await page.locator(".ld-stage").waitFor();
	await page.waitForTimeout(SETTLE_MS);
	await picture(page, `${where}-6-loadout-down`);
	check(
		(await again.count()) === 1,
		`${where}: with no TF2 loadout from the API the merc has ${await again.count()} "Try again" buttons`
	);
	await spoil(page, TF_LOADOUT, null);
	await page.getByRole("tab", { exact: true, name: "Medic" }).click();
	const shown = (await page.locator(".ld-title h2").innerText()).trim();
	check(
		shown.toLowerCase() === "medic",
		`${where}: a press on the Medic opens the ${shown}`
	);

	await page.goto(`${SITE}/account`, { timeout: PAGE_MS });
	await page
		.getByRole("button", { exact: true, name: "Sign out" })
		.first()
		.click();
	await page.waitForURL((url) => url.pathname === "/", { timeout: PAGE_MS });
	await page.close();
	const next = await signIn(context, two);
	await openTaunts(next);
	const theirs = await slotOf(next);
	const mine = await ask<{ tauntBar?: unknown }>(
		next,
		"/api/renown/cosmetics/me"
	);
	await picture(next, `${where}-7-second-merc`);
	check(
		theirs === 1 && !mine.tauntBar,
		`${where}: the next merc to sign in here has the free taunt in slot ${theirs}, and the API ${mine.tauntBar ? "was sent a bar for them" : "has no bar of theirs"}`
	);
	await context.close();
}

// The four parts share nothing, so they run side by side.
const [one, two, three, four, five, six] = [1, 2, 3, 4, 5, 6].map((number) =>
	stack.merc(number, `Test Merc ${number}`)
) as [Merc, Merc, Merc, Merc, Merc, Merc];
const visits = await Promise.allSettled([
	making("desktop", DESKTOP, one),
	taunting("desktop", DESKTOP, two, three),
	making("phone", PHONE, four),
	taunting("phone", PHONE, five, six),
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
