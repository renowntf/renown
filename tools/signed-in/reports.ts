// The run report of made-up runs: this run's credits, the squad's win for a
// merc who joined late, Blitz stars by the wave they are from, and an answer
// that fails. On a desktop and on a phone, on the live site; report.txt has
// a line for each.
//
//   gh workflow run signed-in.yml -f check=reports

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
import { spoil, spoiler } from "./spoil";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const REPORT = "/api/renown/match";
const CAREER_CREDITS = 48_210;
const RUN_CREDITS = 734;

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

/** The game server's report of a run, as the plugin sends it. */
async function played(merc: Merc, runId: string, run: object, more = {}) {
	const answer = await stack.sync(merc, {
		map: "mvm_rottenburg",
		run: {
			ducksEarned: 3,
			durationSeconds: 900,
			missionId: "mvm-rottenburg-mission-1",
			runId,
			stars: 3,
			...run,
		},
		stats: { creditsCollected: CAREER_CREDITS },
		...more,
	});
	if (!answer.ok) {
		throw new Error(`${runId}: ${answer.status} ${await answer.text()}`);
	}
}

const open = (page: Page, runId: string) =>
	page.goto(`${SITE}/match?runId=${runId}`, { timeout: PAGE_MS });

/** The words of the report on screen, on one line, with its picture. */
async function read(page: Page, name: string): Promise<string> {
	const report = page.locator('[data-testid="match-result"]');
	await report.waitFor();
	await page.screenshot({ fullPage: true, path: join(folder, `${name}.png`) });
	return (await report.innerText()).replace(/\s+/g, " ");
}

async function visit(where: string, size: Screen, merc: Merc) {
	await played(merc, `${where}-late`, {
		completed: true,
		completedRun: false,
		scoreboard: { creditsCollected: RUN_CREDITS },
		wave: 8,
		waveStars: [3, 3, 3, 3, 3, 3, 3, 3],
		wavesCompleted: [7, 8],
	});
	await played(
		merc,
		`${where}-blitz`,
		{ completed: false, wave: 6, waveStars: [0, 0, 0, 4, 1, 3] },
		{ playlistId: "blitz" }
	);

	const context = await openScreen(
		browser,
		size,
		size.width < 600 ? "light" : "dark"
	);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, 0);
	const page = await signIn(context, merc);

	await open(page, `${where}-late`);
	const late = await read(page, `${where}-1-late`);
	check(
		/credits to xp 734\b/i.test(late) && !late.includes("48,210"),
		`${where}: 734 credits in the run, 48,210 in the career, and the report says "${late.match(/credits to xp \S+/i)?.[0]}"`
	);
	check(
		/\bcleared\b/i.test(late) && !/run over/i.test(late),
		`${where}: the squad won and the merc joined late: "${late.match(/your squad cleared it[^.]*\./i)?.[0] ?? late.slice(0, 80)}"`
	);

	await open(page, `${where}-blitz`);
	await read(page, `${where}-2-blitz`);
	const waves = await page.locator(".mr__waves li b").allInnerTexts();
	check(
		waves.join(", ").toLowerCase() === "wave 4, wave 5, wave 6",
		`${where}: a Blitz from wave 4 to 6 has stars for ${waves.join(", ")}`
	);

	await spoil(page, REPORT, "fail");
	await open(page, `${where}-late`);
	const again = page.getByRole("button", { exact: true, name: "Try again" });
	await again.waitFor();
	await page.screenshot({ path: join(folder, `${where}-3-failed.png`) });
	const told = (await page.locator(".rn-form p").last().innerText()).trim();
	await spoil(page, REPORT, null);
	await again.click();
	const back = await read(page, `${where}-4-again`);
	check(
		/credits to xp 734\b/i.test(back),
		`${where}: with the API away it says "${told}", and Try again opens the report`
	);
	await context.close();
}

const visits = await Promise.allSettled([
	visit("desktop", DESKTOP, stack.merc(1, "Test Merc 1")),
	visit("phone", PHONE, stack.merc(2, "Test Merc 2")),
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
