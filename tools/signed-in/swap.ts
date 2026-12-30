// Two mercs share one browser. The first reads all their notices and signs
// out; the second signs in and must still find their own as unread. Runs on
// the live site; report.txt has what the bell said to each.
//
//   gh workflow run signed-in.yml -f check=swap

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { DESKTOP, openBrowser, openScreen, signIn } from "./browser";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const SETTLE_MS = 5000;

const lines: string[] = [];
function say(line: string) {
	lines.push(line);
	console.log(line);
}

const stack = await startStack();
const browser = await openBrowser(stack);
const context = await openScreen(browser, DESKTOP);

/** Someone joins this merc's party, so a notice waits for them. */
async function giveNotice(merc: Merc, friend: Merc) {
	const asMerc = await stack.away(merc);
	const { party } = (await asMerc("/api/renown/party/create", {})) as {
		party: { code: string };
	};
	const asFriend = await stack.away(friend);
	await asFriend("/api/renown/party/join", { code: party.code });
}

/** What the bell says to the merc, with its list open for the picture. */
async function bell(page: Page, name: string, picture: string) {
	await page.goto(`${SITE}/`, { timeout: PAGE_MS });
	const button = page.locator(".nt-bell__button").first();
	await button.waitFor({ timeout: PAGE_MS });
	await page.waitForTimeout(SETTLE_MS);
	const label = (await button.getAttribute("aria-label")) ?? "";
	await button.click();
	await page.locator(".nt-row").first().waitFor({ timeout: PAGE_MS });
	const unread = await page.locator(".nt-row__dot").count();
	const all = await page.locator(".nt-row").count();
	// The list slides in; the picture waits for it.
	await page.waitForTimeout(1500);
	await page.screenshot({ path: join(folder, picture) });
	say(`${name}: the bell says "${label}", ${unread} of ${all} unread`);
	return unread;
}

const first = stack.merc(1, "Test Merc One");
const second = stack.merc(2, "Test Merc Two");
await giveNotice(first, stack.merc(3, "Test Merc Three"));
await giveNotice(second, stack.merc(4, "Test Merc Four"));

const one = await signIn(context, first);
await bell(one, first.name, "1-first.png");
await one.locator(".nt-sheet__all").click();
await one.waitForTimeout(SETTLE_MS);
await one.goto(`${SITE}/account`, { timeout: PAGE_MS });
await one
	.getByRole("button", { exact: true, name: "Sign out" })
	.first()
	.click({ timeout: PAGE_MS });
await one.waitForURL((url) => url.pathname === "/", { timeout: PAGE_MS });
await one.close();

const two = await signIn(context, second);
const unread = await bell(two, second.name, "2-second.png");
const ok = unread > 0;
say(`${ok ? "ok" : "FAILED"}: the second merc's own notice is unread`);
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(ok ? 0 : 1);
