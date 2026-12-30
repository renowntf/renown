// The Store's cart and the season pass when things go wrong: a slow
// checkout, a purchase whose answer gets lost, two tabs on one cart, a pass
// that does not load, a claim that pays bars, and a second merc in the same
// browser. On a desktop and on a phone, on the live site; report.txt has a
// line for each, with the API's own records beside it.
//
//   gh workflow run signed-in.yml -f check=store

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import {
	DESKTOP,
	openBrowser,
	openScreen,
	PHONE,
	type Screen,
	signIn,
} from "./browser";
import { openRecords } from "./records";
import { spoil, spoiler } from "./spoil";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const SETTLE_MS = 3000;
const SLOW_MS = 4000;
const BUY = "/cosmetics/buy";
const PASS = "/season-pass";
const SAYS_DOWN = /did not load/i;
const PRETENDS = /preview/i;

const lines: string[] = [];
let failed = 0;
function check(ok: boolean, line: string) {
	const text = `${ok ? "ok" : "FAILED"}: ${line}`;
	lines.push(text);
	console.log(text);
	failed += ok ? 0 : 1;
}

const stack = await startStack();
const records = await openRecords();
const browser = await openBrowser(stack);

async function openStore(page: Page) {
	// A new page each time, also when the address stays the same.
	await page.goto("about:blank");
	await page.goto(`${SITE}/mann-co#cosmetics`, { timeout: PAGE_MS });
	await page.locator(".mc-tile").first().waitFor({ timeout: PAGE_MS });
	await page.waitForTimeout(SETTLE_MS);
}

/** Puts the first good on the shelf that is for sale in the cart. */
async function addOne(page: Page): Promise<string> {
	const tile = page.locator(".mc-tile[data-state='sale']").first();
	const name = (await tile.locator(".mc-tile__name").innerText()).trim();
	await tile.click();
	await page
		.getByRole("button", { exact: true, name: "Add to cart" })
		.first()
		.click();
	await page
		.getByRole("button", { exact: true, name: "Back to the shelf" })
		.first()
		.click();
	await page.waitForTimeout(1000);
	return name;
}

const cartLabel = (page: Page) =>
	page.getByTestId("store-cart-button").getAttribute("aria-label");

async function pay(page: Page) {
	await page.getByTestId("store-cart-button").click();
	await page.getByTestId("store-checkout").first().click();
}

const sameWords = (text: string, name: string) =>
	text.toLowerCase().includes(name.toLowerCase());

const picture = (page: Page, name: string) =>
	page.screenshot({ path: join(folder, `${name}.png`) });

async function openVisit(size: Screen) {
	const theme = size.width < 600 ? "light" : "dark";
	const context = await openScreen(browser, size, theme);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, SLOW_MS);
	return context;
}

/** A second good tapped while the first one's sheet is still closing. */
async function quickTaps(page: Page, where: string) {
	const tiles = page.locator(".mc-tile[data-state='sale']");
	await tiles.first().click();
	const name = (
		await tiles.nth(1).locator(".mc-tile__name").innerText()
	).trim();
	await page
		.getByRole("button", { exact: true, name: "Back to the shelf" })
		.first()
		.click();
	await tiles.nth(1).click();
	await page.waitForTimeout(SETTLE_MS);
	const sheets = await page.getByRole("dialog").allInnerTexts();
	await picture(page, `${where}-7-second-tap`);
	check(
		sheets.length === 1 && sameWords(sheets[0] ?? "", name),
		`${where}: ${name} tapped while the last sheet closes, and ${sheets.length} sheet is open`
	);
}

/** Checkouts: a slow one, and one whose answer gets lost. */
async function shopping(where: string, size: Screen, one: Merc) {
	const context = await openVisit(size);
	const page = await signIn(context, one);
	await openStore(page);
	await quickTaps(page, where);
	await records.pay(one.steamId, 800);

	// A slow checkout keeps the order on screen until it is done.
	await openStore(page);
	const picked = [await addOne(page), await addOne(page)];
	await spoil(page, BUY, "slow");
	await pay(page);
	await page.waitForTimeout(SLOW_MS / 2);
	const paying = await page.getByTestId("store-cart").innerText();
	await picture(page, `${where}-1-paying`);
	check(
		picked.every((name) => sameWords(paying, name)),
		`${where}: while it is being paid the cart still lists the order`
	);
	await page.getByTestId("store-order").waitFor();
	await page.waitForTimeout(SETTLE_MS);
	await picture(page, `${where}-2-order`);

	// The API sells, and its answer never arrives.
	await openStore(page);
	const lost = await addOne(page);
	const before = await records.wallet(one.steamId);
	await spoil(page, BUY, "lose");
	await pay(page);
	const order = page.getByTestId("store-order");
	await order.waitFor();
	await page.waitForTimeout(SETTLE_MS);
	const told = (await order.innerText()).replaceAll("\n", " ");
	const after = await records.wallet(one.steamId);
	await picture(page, `${where}-3-lost-answer`);
	check(
		after.owned.length === before.owned.length + 1 &&
			sameWords(told, "yours now"),
		`${where}: ${lost} was sold for ${before.bars - after.bars} bars with the answer lost, and the order says "${told}"`
	);

	await context.close();
}

/** Two tabs on one cart, the pass, and the next merc in this browser. */
async function sharing(where: string, size: Screen, one: Merc, two: Merc) {
	const context = await openVisit(size);
	const page = await signIn(context, one);

	// Two tabs, one cart.
	await openStore(page);
	const other = await context.newPage();
	await openStore(other);
	await addOne(page);
	const second = other.locator(".mc-tile[data-state='sale']").nth(3);
	await second.click();
	await other
		.getByRole("button", { exact: true, name: "Add to cart" })
		.first()
		.click();
	await other.waitForTimeout(SETTLE_MS);
	const [here, there] = [await cartLabel(page), await cartLabel(other)];
	await other.close();
	check(
		here === "Your cart, 2 items" && there === here,
		`${where}: one item added in each of two tabs, and they say "${here}" and "${there}"`
	);

	// The pass does not load: nothing to claim, and it says so.
	await spoil(page, PASS, "fail");
	await page.goto(`${SITE}/pass`, { timeout: PAGE_MS });
	const foot = page.locator(".bp-foot");
	await foot.waitFor();
	await page.waitForTimeout(SETTLE_MS);
	const words = (await foot.innerText()).replaceAll("\n", " ");
	const claims = page.getByRole("button", { name: /^claim/i });
	await foot.scrollIntoViewIfNeeded();
	await picture(page, `${where}-4-pass-down`);
	check(
		SAYS_DOWN.test(words) &&
			!PRETENDS.test(words) &&
			(await claims.count()) === 0,
		`${where}: with no answer from the pass it says "${words}" and has ${await claims.count()} claim buttons`
	);

	// Then it does, and a claim's bars reach the purse at the top.
	await spoil(page, PASS, null);
	const again = page.getByRole("button", { exact: true, name: "Try again" });
	if ((await again.count()) > 0) {
		await again.click();
	} else {
		await page.reload({ timeout: PAGE_MS });
	}
	const all = page.getByRole("button", { name: /^claim all/i });
	await all.waitFor();
	const purse = page.locator(".rn-purse__bars").first();
	await purse.waitFor({ state: "attached" });
	const had = await records.wallet(one.steamId);
	await all.click();
	await page.waitForTimeout(SETTLE_MS * 2);
	const has = await records.wallet(one.steamId);
	const shown = await purse.getAttribute("aria-label");
	await picture(page, `${where}-5-claimed`);
	check(
		has.bars > had.bars && Number.parseInt(shown ?? "", 10) === has.bars,
		`${where}: the claim took the wallet from ${had.bars} to ${has.bars}, and the purse says "${shown}"`
	);

	// Another merc in the same browser has a cart of their own.
	await page.goto(`${SITE}/account`, { timeout: PAGE_MS });
	await page
		.getByRole("button", { exact: true, name: "Sign out" })
		.first()
		.click();
	await page.waitForURL((url) => url.pathname === "/", { timeout: PAGE_MS });
	await page.close();
	const next = await signIn(context, two);
	await openStore(next);
	const theirs = await cartLabel(next);
	await picture(next, `${where}-6-second-merc`);
	check(
		theirs === "Your cart, 0 items",
		`${where}: the next merc to sign in here finds "${theirs}"`
	);
	await context.close();
}

// The four parts share nothing, so they run side by side.
const [one, two, three, four, five, six] = [1, 2, 3, 4, 5, 6].map((number) =>
	stack.merc(number, `Test Merc ${number}`)
) as [Merc, Merc, Merc, Merc, Merc, Merc];
const visits = await Promise.allSettled([
	shopping("desktop", DESKTOP, one),
	sharing("desktop", DESKTOP, two, three),
	shopping("phone", PHONE, four),
	sharing("phone", PHONE, five, six),
]);
for (const { reason, status } of visits as PromiseRejectedResult[]) {
	if (status === "rejected") {
		check(false, `the check broke off: ${reason}`);
	}
}
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
await records.close();
stack.close();
process.exit(failed === 0 ? 0 : 1);
