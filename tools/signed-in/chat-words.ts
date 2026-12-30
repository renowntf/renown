// Do words typed in the chat stay until they are sent? Two made-up mercs in
// one party, at a desk and on a phone: each types in the Global chat and in
// the Party chat, reloads, and reads both. Nothing is sent.
//
//   gh workflow run signed-in.yml -f check=chat-words

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import {
	ask,
	DESKTOP,
	openBrowser,
	openScreen,
	PHONE,
	signIn,
} from "./browser";
import { SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const WAIT_MS = 45_000;
const OPENS_MS = 5000;
/** A page with the chat and without a 3D scene. */
const PAGE = "/items";
const INPUT = '[data-testid="chat-input"]';
const WORDS = {
	global: "Words for everyone",
	party: "Words for the party",
};
type Room = keyof typeof WORDS;

/** Opens the chat, when it is not open yet, at one room. */
async function openRoom(page: Page, room: Room): Promise<void> {
	const tab = page.locator(`[data-testid="chat-room-${room}"]`);
	const button = page.locator('[data-testid="chat-button"]');
	await button.waitFor({ timeout: WAIT_MS });
	// A wide screen opens the chat again by itself after a reload.
	await page
		.locator('[data-testid="chat-panel"]')
		.waitFor({ timeout: OPENS_MS })
		.catch(async () => {
			await button.click({ timeout: WAIT_MS });
		});
	await tab.click({ timeout: WAIT_MS });
	await page
		.locator(`[data-testid="chat-room-${room}"][aria-selected="true"]`)
		.waitFor({ timeout: WAIT_MS });
	await page.locator(INPUT).waitFor({ timeout: WAIT_MS });
}

const stack = await startStack();
const browser = await openBrowser(stack);
const desk = await signIn(
	await openScreen(browser, DESKTOP),
	stack.merc(1, "Test Merc One")
);
const phone = await signIn(
	await openScreen(browser, PHONE),
	stack.merc(2, "Test Merc Two")
);
const { party } = await ask<{ party: { code: string } }>(
	desk,
	"/api/renown/party/create",
	{}
);
await ask(phone, "/api/renown/party/join", { code: party.code });

const rows: string[] = [];
let lost = 0;
async function check(name: string, page: Page): Promise<void> {
	const read = async (room: Room, when: string) => {
		await openRoom(page, room);
		const found = await page.locator(INPUT).inputValue();
		const kept = found === WORDS[room];
		lost += kept ? 0 : 1;
		const row = `${kept ? "KEPT" : "LOST"} ${name}, ${room} chat, ${when}: "${found}"`;
		rows.push(row);
		console.log(row);
		await page.screenshot({
			path: join(folder, `${name}-${room}-${when.replaceAll(" ", "-")}.png`),
		});
	};
	await page.goto(`${SITE}${PAGE}`, { timeout: WAIT_MS });
	await openRoom(page, "global");
	await page.fill(INPUT, WORDS.global);
	await openRoom(page, "party");
	const moved = await page.locator(INPUT).inputValue();
	rows.push(`${name}, party chat before typing: "${moved}"`);
	lost += moved === "" ? 0 : 1;
	await page.fill(INPUT, WORDS.party);
	await read("global", "after the party chat");
	await page.reload({ timeout: WAIT_MS });
	await read("global", "after a reload");
	await read("party", "after a reload");
}

try {
	await Promise.all([check("desktop", desk), check("phone", phone)]);
} catch (error) {
	rows.push(`FAILED ${error}`);
	lost += 1;
	await desk.screenshot({ path: join(folder, "failed-desktop.png") });
	await phone.screenshot({ path: join(folder, "failed-phone.png") });
}
console.log(rows.join("\n"));
writeFileSync(join(folder, "report.txt"), `${rows.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(lost > 0 ? 1 : 0);
