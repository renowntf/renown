// A partner taunt of two mercs in one party, as both see it in the lobby, at
// a desk and on a phone. The first buys the High Five with bars and starts
// it, the second presses Join: pictures of both screens before, during and
// after. The pictures show how the two stand; report.txt says what was sold
// and that a taunt with its partner takes no third merc.
//
//   gh workflow run signed-in.yml -f check=taunt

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
import { openRecords } from "./records";
import { SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const WAIT_MS = 45_000;
/** Two lobbies at once on a machine without a graphics card: 70 s and more. */
const STAND_MS = 120_000;
const MERCS = 3;
const TAUNT = "high-five";
const ITEM = `taunt-${TAUNT}`;
const PRICE = 45;
const FRAMES = 14;
/** A picture takes 2 seconds here, as long as the taunt: the stage's clock
 * runs this much slower while it plays. */
const SLOWER = 5;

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
const records = await openRecords();
const browser = await openBrowser(stack);
const one = stack.merc(1, "Test Merc One");
const two = stack.merc(2, "Test Merc Two");
const third = stack.merc(3, "Test Merc Three");
const [desk, phone, other] = await Promise.all([
	openScreen(browser, DESKTOP).then((screen) => signIn(screen, one)),
	openScreen(browser, PHONE).then((screen) => signIn(screen, two)),
	openScreen(browser, PHONE).then((screen) => signIn(screen, third)),
]);
/** Opens the lobby and waits until the whole party is drawn there. */
async function openLobby(page: Page) {
	await page.goto(SITE, { timeout: WAIT_MS });
	await page.waitForFunction(
		(mercs) =>
			document.querySelectorAll(".sq-fig[data-drawn=true]").length >= mercs,
		MERCS,
		{ timeout: STAND_MS }
	);
}
/** Slows the clock the taunts run by (lineup-stage-taunts.ts clockNow). */
async function slowDown(page: Page) {
	await page.evaluate((slower) => {
		const real = performance.now.bind(performance);
		const from = real();
		performance.now = () => from + (real() - from) / slower;
	}, SLOWER);
}
const both = (name: string) =>
	Promise.all(
		(
			[
				["desktop", desk],
				["phone", phone],
			] as [string, Page][]
		).map(([screen, page]) =>
			page.screenshot({ path: join(folder, `${name}-${screen}.png`) })
		)
	);

try {
	await records.pay(one.steamId, PRICE);
	await ask(desk, "/api/renown/cosmetics/buy", { itemId: ITEM });
	const wallet = await records.wallet(one.steamId);
	check(
		wallet.bars === 0 && wallet.owned.includes(ITEM),
		`the High Five is sold for ${PRICE} bars: ${wallet.bars} left`
	);
	const { party } = await ask<{ party: { code: string } }>(
		desk,
		"/api/renown/party/create",
		{}
	);
	await Promise.all(
		[phone, other].map((page) =>
			ask(page, "/api/renown/party/join", { code: party.code })
		)
	);
	await Promise.all([desk, phone].map(openLobby));
	await both("0-before");
	await Promise.all([desk, phone].map(slowDown));

	await ask(desk, "/api/renown/party/taunt", { tauntId: TAUNT });
	const button = phone.getByRole("button", { exact: true, name: "Join" });
	await button.click({ timeout: 8000 });
	check(true, "the second merc is asked to join, and presses Join");
	for (let frame = 1; frame <= FRAMES; frame += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one moment after another
		await both(`${frame}-taunt`);
		await pause(200);
	}
	const refused = await ask(other, "/api/renown/party/taunt", {
		tauntId: TAUNT,
		with: one.steamId,
	}).then(
		() => false,
		() => true
	);
	check(refused, "a third merc cannot join it as well");
	await pause(4000 * SLOWER);
	await both("9-after");
} catch (error) {
	check(false, String(error));
	await both("failed");
}
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
await records.close();
stack.close();
process.exit(failed > 0 ? 1 : 0);
