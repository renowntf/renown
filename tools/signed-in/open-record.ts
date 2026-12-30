// A merc plays while the site stays open: the season contract they finish in
// the game shows as paid when they come back to the tab, without a reload. On
// a desktop and on a phone, on the live site; report.txt has a line for each.
// It takes about two minutes: the page asks again at most once a minute.
//
//   gh workflow run signed-in.yml -f check=open-record

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { syncXp } from "../../apps/server/src/test-helpers/sync-payload";
import { SEASON_CONTRACTS } from "../../packages/game-data/src/index";
import { DESKTOP, openBrowser, openScreen, PHONE, signIn } from "./browser";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const AWAY_MS = 62_000;
const SETTLE_MS = 8000;
const [FIRST, SECOND] = SEASON_CONTRACTS;

const lines: string[] = [];
let failed = 0;
function check(ok: boolean, line: string) {
	const text = `${ok ? "ok" : "FAILED"}: ${line}`;
	lines.push(text);
	console.log(text);
	failed += ok ? 0 : 1;
}
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const stack = await startStack();
const browser = await openBrowser(stack);

/** The game server's report: these season contracts are done. */
async function finish(merc: Merc, ids: readonly (string | undefined)[]) {
	const response = await stack.sync(merc, {
		contracts: SEASON_CONTRACTS.map(({ goal, id }) => ({
			completed: ids.includes(id),
			id,
			progress: ids.includes(id) ? goal : 0,
		})),
		seasonNumber: 1,
		xp: syncXp(0),
	});
	if (!response.ok) {
		throw new Error(`Sync: ${response.status} ${await response.text()}`);
	}
}

const paid = (page: Page) => page.locator(".ct-season .is-done").count();

for (const { merc, name, size } of [
	{ merc: stack.merc(1, "Test Merc 1"), name: "desktop", size: DESKTOP },
	{ merc: stack.merc(2, "Test Merc 2"), name: "phone", size: PHONE },
]) {
	// biome-ignore lint/performance/noAwaitInLoops: one screen at a time.
	await finish(merc, [FIRST?.id]);
	const context = await openScreen(browser, size);
	context.setDefaultTimeout(PAGE_MS);
	const page = await signIn(context, merc);
	await page.goto(`${SITE}/contracts#season`, { timeout: PAGE_MS });
	await page.locator(".ct-season .is-done").first().waitFor();
	const before = await paid(page);
	check(before === 1, `${name}: one contract is paid before (${before})`);

	await finish(merc, [FIRST?.id, SECOND?.id]);
	await pause(AWAY_MS);
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await pause(SETTLE_MS);
	const after = await paid(page);
	check(after === 2, `${name}: the one from the game shows after (${after})`);
	await page.screenshot({ path: join(folder, `${name}.png`) });
	await context.close();
}

writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(failed > 0 ? 1 : 0);
