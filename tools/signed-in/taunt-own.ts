// The two ways to have a taunt, on the live site. At a desk a merc buys one in
// the Store with bars; on a phone another has one in their TF2 backpack and
// pays nothing. Both find it on the Loadout's Taunts shelf, make it their
// victory pose and play it from the lobby's taunt bar. The backpack is a
// made-up Steam answer through the API's own reader (steam-backpack.ts).
//
//   gh workflow run signed-in.yml -f check=taunt-own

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
import { openRecords } from "./records";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const WAIT_MS = 45_000;
/** The lobby in 3D on a machine without a graphics card. */
const STAND_MS = 120_000;
const FRAMES = 4;
/** The shelf writes it in capitals. */
const FROM_BACKPACK = /from your TF2 backpack/i;

interface Taunt {
	id: string;
	name: string;
}
const BOUGHT = { id: "commending-clap", name: "Commending Clap", price: 36 };
const BROUGHT = { defindex: 1157, id: "kazotsky-kick", name: "Kazotsky Kick" };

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
const picture = (page: Page, name: string) =>
	page.screenshot({ path: join(folder, `${name}.png`) });
const button = (page: Page, name: string) =>
	page.getByRole("button", { exact: true, name }).first();

async function visit(size: Screen, merc: Merc) {
	const context = await openScreen(browser, size);
	context.setDefaultTimeout(WAIT_MS);
	return await signIn(context, merc);
}

/** The taunt on the Loadout's shelf, and as the victory pose. */
async function onShelf(page: Page, where: string, taunt: Taunt) {
	await page.goto(`${SITE}/loadout#taunts`, { timeout: WAIT_MS });
	const card = page.getByTestId(`loadout-taunt-${taunt.id}`);
	await card.click();
	const words = await card.innerText();
	await button(page, "Use as victory pose").click();
	await button(page, "Your victory pose").waitFor();
	await page.waitForTimeout(1000);
	await picture(page, `${where}-2-loadout`);
	await card.scrollIntoViewIfNeeded();
	await picture(page, `${where}-2-loadout-card`);
	const { tauntBar } = await ask<{ tauntBar?: { victory?: string } }>(
		page,
		"/api/renown/cosmetics/me"
	);
	check(
		tauntBar?.victory === taunt.id,
		`${where}: the API keeps ${taunt.name} as the victory pose`
	);
	return words;
}

/** Plays the taunt from the bar in the lobby. */
async function play(page: Page, where: string, taunt: Taunt) {
	await page.goto(SITE, { timeout: WAIT_MS });
	const open = page.locator(".lb__taunt[data-standing=true]");
	await open.waitFor({ timeout: STAND_MS });
	await open.click();
	const slot = page.getByRole("menuitem", { name: taunt.name });
	await slot.waitFor();
	// The phone's drawer slides in.
	await page.waitForTimeout(1000);
	await picture(page, `${where}-3-bar`);
	await slot.click();
	for (let frame = 1; frame <= FRAMES; frame += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one moment after another
		await picture(page, `${where}-4-taunt-${frame}`);
	}
	check(true, `${where}: ${taunt.name} is on the taunt bar and was picked`);
}

async function buys(merc: Merc) {
	const page = await visit(DESKTOP, merc);
	await records.pay(merc.steamId, BOUGHT.price);
	await page.goto(`${SITE}/mann-co#taunts`, { timeout: WAIT_MS });
	await page.getByTestId(`store-taunt-${BOUGHT.id}`).click();
	await button(page, "Add to cart").click();
	await button(page, "Back to the shelf").click();
	await page.getByTestId("store-cart-button").click();
	await page.getByTestId("store-checkout").first().click();
	await page.getByTestId("store-order").waitFor();
	await page.waitForTimeout(1000);
	await picture(page, "desktop-1-order");
	const wallet = await records.wallet(merc.steamId);
	check(
		wallet.bars === 0 && wallet.owned.includes(`taunt-${BOUGHT.id}`),
		`desktop: the Store sold ${BOUGHT.name} for ${BOUGHT.price} bars, ${wallet.bars} left`
	);
	const words = await onShelf(page, "desktop", BOUGHT);
	check(!FROM_BACKPACK.test(words), "desktop: the shelf calls it no TF2 item");
	await play(page, "desktop", BOUGHT);
}

async function brings(merc: Merc) {
	await records.backpack(merc.steamId, [BROUGHT.defindex]);
	const page = await visit(PHONE, merc);
	const words = await onShelf(page, "phone", BROUGHT);
	check(
		FROM_BACKPACK.test(words),
		`phone: the shelf says ${BROUGHT.name} is from the TF2 backpack`
	);
	const wallet = await records.wallet(merc.steamId);
	check(
		wallet.owned.length === 0 && wallet.bars === 0,
		"phone: nothing was bought"
	);
	await play(page, "phone", BROUGHT);
}

const visits = await Promise.allSettled([
	buys(stack.merc(1, "Test Merc One")),
	brings(stack.merc(2, "Test Merc Two")),
]);
for (const { reason, status } of visits as PromiseRejectedResult[]) {
	if (status === "rejected") {
		check(false, `the check broke off: ${reason}`);
	}
}
if (failed > 0) {
	const pages = browser.contexts().flatMap((context) => context.pages());
	await Promise.all(pages.map((page, i) => picture(page, `failed-${i}`)));
}
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
await records.close();
stack.close();
process.exit(failed === 0 ? 0 : 1);
