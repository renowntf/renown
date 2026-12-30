// Work on a mission that is not saved yet: a refresh in the middle of a slow
// save, Back while saves fail, two tabs, and somebody else's editor address.
// On a desktop and on a phone, on the live site; report.txt has a line for
// each.
//
//   gh workflow run signed-in.yml -f check=workshop-kept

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
/** Longer than the pause before a save, shorter than a slow answer. */
const SENT_MS = 2000;
const SLOW_MS = 8000;
const MAKER = "/api/renown/mission-maker";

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

async function openVisit(size: Screen) {
	const theme = size.width < 600 ? "light" : "dark";
	const context = await openScreen(browser, size, theme);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, SLOW_MS);
	return context;
}

const nameBox = (page: Page) => page.getByPlaceholder("Such as Decoy Disaster");
const idOf = (page: Page) => page.url().split("/").at(-1) ?? "";

/** The name the API has, or "" when it has no such mission of this merc. */
async function storedName(page: Page, id: string): Promise<string> {
	const answer = await ask<{ mission: { title: string } }>(
		page,
		`${MAKER}/${id}`
	).catch(() => null);
	return answer?.mission.title ?? "";
}

async function keeping(where: string, size: Screen, merc: Merc, friend: Merc) {
	const context = await openVisit(size);
	const guest = await context.newPage();
	await guest.goto(`${SITE}/workshop/edit/abcdefghij12`, { timeout: PAGE_MS });
	const signInLink = guest
		.locator(".ws")
		.getByRole("link", { exact: true, name: "Sign in" });
	await signInLink.waitFor();
	await signInLink.click();
	await guest.waitForURL((url) => url.pathname === "/login");
	const back = await guest.evaluate(
		() => sessionStorage.getItem("renown.return-path") ?? ""
	);
	check(
		back.endsWith("/workshop/edit/abcdefghij12"),
		`${where}: "Sign in" in the editor remembers "${back}" to come back to`
	);
	await guest.close();

	const page = await signIn(context, merc);
	page.on("dialog", (dialog) => dialog.accept());
	await page.goto(`${SITE}/workshop`, { timeout: PAGE_MS });
	await page.getByRole("button", { name: "Make a mission" }).click();
	await nameBox(page).waitFor();
	const id = idOf(page);

	// A refresh while the answer to the first save is on its way.
	await spoil(page, `${MAKER}/${id}`, "slow");
	await nameBox(page).fill("First name");
	await page.waitForTimeout(SENT_MS);
	await nameBox(page).fill("Second name");
	await spoil(page, "", null);
	await page.reload({ timeout: PAGE_MS });
	await nameBox(page).waitFor();
	const refreshed = await nameBox(page).inputValue();
	await page.waitForTimeout(SETTLE_MS);
	await page.screenshot({ path: join(folder, `${where}-1-refreshed.png`) });
	const saved = await storedName(page, id);
	check(
		refreshed === "Second name" && saved === "Second name",
		`${where}: a refresh during a slow save opens "${refreshed}", and the API has "${saved}"`
	);

	// Left for the list while no save gets through, then Back.
	await spoil(page, `${MAKER}/${id}`, "fail");
	await nameBox(page).fill("Third name");
	await page.waitForTimeout(SENT_MS);
	await page.getByRole("link", { name: "All your missions" }).click();
	await page.waitForURL((url) => url.pathname === "/workshop");
	await page.waitForTimeout(SETTLE_MS);
	await spoil(page, "", null);
	await page.goBack();
	await nameBox(page).waitFor();
	const returned = await nameBox(page).inputValue();
	await page.waitForTimeout(SETTLE_MS);
	check(
		returned === "Third name" && (await storedName(page, id)) === "Third name",
		`${where}: Back to the editor after failed saves opens "${returned}"`
	);

	// A second tab changes it, then the first one is used again.
	const other = await context.newPage();
	await other.goto(page.url(), { timeout: PAGE_MS });
	await nameBox(other).waitFor();
	await nameBox(other).fill("From the other tab");
	await other.waitForTimeout(SETTLE_MS);
	await page.bringToFront();
	// This browser shows every tab at once, so the page is told.
	await page.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange"))
	);
	await page.waitForTimeout(SETTLE_MS);
	const seen = await nameBox(page).inputValue();
	const robots = page.getByRole("spinbutton", { name: "Robots" }).first();
	await robots.fill("9999");
	await page.waitForTimeout(SETTLE_MS);
	const told = (await page.locator(".ws-save").innerText()).trim();
	check(
		seen === "From the other tab" && told === "Saved",
		`${where}: back in the first tab the name is "${seen}", and a change there says "${told}"`
	);
	const bound = page.getByText("100 at most");
	await robots.scrollIntoViewIfNeeded();
	await page.screenshot({ path: join(folder, `${where}-2-bound.png`) });
	check(
		(await bound.count()) > 0,
		`${where}: 9999 robots typed, and the page ${(await bound.count()) > 0 ? "says 100 is the most" : "says nothing"}`
	);
	await context.close();

	// A friend who got the editor's address.
	const theirs = await openVisit(size);
	const guestPage = await signIn(theirs, friend);
	await guestPage.goto(`${SITE}/workshop/edit/${id}`, { timeout: PAGE_MS });
	await nameBox(guestPage).waitFor();
	await nameBox(guestPage).fill("Made by a friend");
	await guestPage.waitForTimeout(SETTLE_MS * 2);
	const moved = idOf(guestPage);
	const kept = await storedName(guestPage, moved);
	await guestPage.screenshot({ path: join(folder, `${where}-3-friend.png`) });
	check(
		moved !== id && kept === "Made by a friend",
		`${where}: a mission made at somebody else's address ${moved === id ? "stays there" : "moves to its own"}, and the API has "${kept}"`
	);
	await theirs.close();
}

const [one, two, three, four] = [1, 2, 3, 4].map((number) =>
	stack.merc(number, `Test Merc ${number}`)
) as [Merc, Merc, Merc, Merc];
const visits = await Promise.allSettled([
	keeping("desktop", DESKTOP, one, two),
	keeping("phone", PHONE, three, four),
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
