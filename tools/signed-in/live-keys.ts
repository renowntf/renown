// Escape on the live map: it closes the big map and stays on the match page,
// and only the next press goes back to the lobby. Escape on the scoreboard
// closes the scoreboard. On a desktop and on an iPad with a keyboard, on the
// live site; report.txt has a line for each.
//
//   gh workflow run signed-in.yml -f check=live-keys

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { DESKTOP, openBrowser, openScreen, TABLET } from "./browser";
import { SERVER_ID, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
/** Long enough for the lobby to come, if the key went that far. */
const SETTLE_MS = 2500;
const MATCH = `/live/${SERVER_ID}`;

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
const merc = stack.merc(1, "Test Merc 1");
const began = Date.now() - 120_000;
const report = () =>
	stack.live({
		connectAddress: "203.0.113.5:27015",
		ducksEarned: 0,
		label: "Example Missions",
		map: "mvm_decoy",
		maxPlayers: 6,
		missionId: "mvm_decoy_intermediate",
		mode: "rift",
		phase: "wave",
		players: [
			{
				alive: true,
				bot: false,
				classId: "soldier",
				credits: 100,
				damage: 900,
				healing: 0,
				name: merc.name,
				steamId: merc.steamId,
				support: 0,
				tankDamage: 0,
				uid: 1,
			},
		],
		playlistId: "missions",
		runId: "decoy-1",
		startedAt: new Date(began).toISOString(),
		syncedAt: new Date().toISOString(),
		wave: 2,
		waveStars: [],
		waves: 7,
	});

const pathOf = (page: Page) => new URL(page.url()).pathname;

async function escape(page: Page) {
	await page.keyboard.press("Escape");
	await page.waitForTimeout(SETTLE_MS);
}

/** Whether the map's picture is on the page now, without waiting for it. */
const hasPicture = (page: Page) =>
	page
		.locator(".lv-radar__plot img")
		.evaluate((map: HTMLImageElement) => map.complete && map.naturalWidth > 0);

async function look(where: string, screen: typeof DESKTOP) {
	const context = await openScreen(browser, screen, "dark");
	context.setDefaultTimeout(PAGE_MS);
	const page = await context.newPage();
	await page.goto(`${SITE}${MATCH}`, { timeout: PAGE_MS });
	await page.getByTestId("live-board").waitFor();

	await page.getByTestId("live-scoreboard-open").first().click();
	await page.locator("dialog[open]").waitFor();
	await escape(page);
	check(
		pathOf(page) === MATCH && (await page.locator("dialog[open]").count()) === 0,
		`${where}: Escape on the scoreboard closes it and the page is ${pathOf(page)}`
	);

	const before = await hasPicture(page);
	await page.getByTestId("live-radar-grow").click();
	check(
		before && (await hasPicture(page)),
		`${where}: the map keeps its picture when it grows`
	);
	await page.locator(".lv-radar.is-big").waitFor();
	await page.screenshot({ path: join(folder, `${where}-1-big.png`) });
	await escape(page);
	const big = await page.locator(".lv-radar.is-big").count();
	await page.screenshot({ path: join(folder, `${where}-2-closed.png`) });
	check(
		pathOf(page) === MATCH && big === 0,
		`${where}: Escape on the big map closes it and the page is ${pathOf(page)}`
	);

	await escape(page);
	check(
		pathOf(page) !== MATCH,
		`${where}: the next Escape goes back, to ${pathOf(page)}`
	);
	await context.close();
}

async function run() {
	await report();
	const sending = setInterval(() => report().catch(console.error), 5000);
	await look("desktop", DESKTOP);
	await look("ipad", TABLET);
	clearInterval(sending);
}

await run().catch((reason) => check(false, `the check broke off: ${reason}`));
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(failed === 0 ? 0 : 1);
