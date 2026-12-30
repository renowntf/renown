// One made-up match on every live page: one merc and four bots in the list,
// on the match page, its scoreboard and Play; a timer that runs evenly on a
// device whose clock is an hour off and never goes back when the signal is
// lost; a new mission on the same map at once; a slow old answer; and a late
// report of an empty server. On a desktop and on a phone, on the live site;
// report.txt has a line for each. It takes about two minutes: the timer has
// to run through a whole minute, the time between two asks.
//
//   gh workflow run signed-in.yml -f check=live-matches

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { DESKTOP, openBrowser, openScreen, PHONE, signIn } from "./browser";
import { spoil, spoiler } from "./spoil";
import { API, SERVER_ID, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const SLOW_MS = 8000;
const REPORT_MS = 5000;
const MINUTE_S = 66;
/** The signal counts as lost 30 seconds after the last report. */
const LOST_S = 42;
const WATCH = `/api/renown/watch/${SERVER_ID}`;
const FIRST = "mvm_decoy_intermediate";
const SECOND = "mvm_decoy_intermediate2";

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
const picture = (page: Page, name: string) =>
	page.screenshot({ path: join(folder, `${name}.png`) });
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const began = Date.now() - 120_000;
const player = (uid: number, bot: boolean) => ({
	alive: true,
	bot,
	classId: "soldier",
	credits: 100,
	damage: 900,
	healing: 0,
	name: bot ? `Bot ${uid}` : merc.name,
	...(bot ? {} : { seasonLevel: 100, steamId: merc.steamId }),
	support: 0,
	tankDamage: 0,
	uid,
});
const match = { missionId: FIRST, runId: "decoy-1", wave: 2 };
const report = (more: object = {}) =>
	stack.live({
		connectAddress: "203.0.113.5:27015",
		ducksEarned: 0,
		label: "Example Missions",
		map: "mvm_decoy",
		maxPlayers: 6,
		mode: "rift",
		phase: "wave",
		playedSeconds: Math.floor((Date.now() - began) / 1000),
		players: [player(1, false), ...[2, 3, 4, 5].map((uid) => player(uid, true))],
		playlistId: "missions",
		startedAt: new Date(began).toISOString(),
		syncedAt: new Date().toISOString(),
		waveStars: [],
		waves: 7,
		...match,
		...more,
	});

/** Runs in the page before its own code: a device clock an hour fast. */
function hourFast() {
	const RealDate = Date;
	const now = () => RealDate.now() + 3_600_000;
	window.Date = new Proxy(RealDate, {
		construct: (target, given, self) =>
			Reflect.construct(target, given.length === 0 ? [now()] : given, self),
		get: (target, key) => (key === "now" ? now : Reflect.get(target, key)),
	});
}

async function newContext(phone: boolean, wrongClock: boolean) {
	const context = await openScreen(
		browser,
		phone ? PHONE : DESKTOP,
		phone ? "light" : "dark"
	);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, SLOW_MS);
	if (wrongClock) {
		await context.addInitScript(hourFast);
	}
	return context;
}

const card = (page: Page) => page.locator('[data-testid="live-watch-match"]');
const board = (page: Page) => page.locator('[data-testid="live-board"]');
const wordsOf = async (page: Page) =>
	(await board(page).innerText()).replace(/\s+/g, " ");

/** The timer of a page as seconds, once a second. */
async function readTimer(page: Page, selector: string, seconds: number) {
	return await page.evaluate(
		async ([where, count]) => {
			const read: number[] = [];
			for (let i = 0; i < Number(count); i += 1) {
				const text = document.querySelector(String(where))?.textContent ?? "";
				read.push(
					text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0)
				);
				// biome-ignore lint/performance/noAwaitInLoops: one look a second.
				await new Promise((done) => setTimeout(done, 1000));
			}
			return read;
		},
		[selector, seconds] as const
	);
}
const steps = (read: number[]) =>
	read.slice(1).map((value, at) => value - (read[at] ?? 0));

/** The longest the timer stood on one number, in looks. */
function longestStop(read: number[]): number {
	let most = 0;
	let now = 0;
	for (const step of steps(read)) {
		now = step === 0 ? now + 1 : 0;
		most = Math.max(most, now);
	}
	return most;
}

/** What a new stream says first: its place, for a browser that loses it. */
async function streamStart(page: Page): Promise<string> {
	return await page.evaluate(async (url) => {
		const reader = (await fetch(url)).body?.getReader();
		const first = await reader?.read();
		await reader?.cancel();
		return new TextDecoder().decode(first?.value);
	}, `${API}/api/renown/events?topics=watch`);
}

/** The merc of the match on Play, which asks once a server has players. */
async function onPlay() {
	const home = await newContext(false, false);
	const play = await signIn(home, merc);
	await stack.serverUp({ missionId: FIRST, players: 1 });
	await play.goto(`${SITE}/play`, { timeout: PAGE_MS });
	const deployed = play.getByTestId("live-match-button");
	await deployed.waitFor().catch(() => picture(play, "desktop-4-no-button"));
	const told = (await deployed.innerText()).replace(/\s+/g, " ");
	await picture(play, "desktop-4-play");
	check(/\b1 merc deployed/i.test(told), `desktop: Play says "${told}"`);
	const first = await streamStart(play);
	const placed = /^id: ?\d+$/m.test(first);
	check(
		placed,
		`the first message of a new stream ${placed ? "has" : "lacks"} its place`
	);
	await home.close();
}

async function run() {
	await report();
	const sending = setInterval(() => report().catch(console.error), REPORT_MS);
	const looks = await Promise.all(
		[false, true].map(async (phone) => {
			const where = phone ? "phone" : "desktop";
			const context = await newContext(phone, true);
			const list = await context.newPage();
			await list.goto(`${SITE}/live`, { timeout: PAGE_MS });
			await card(list).waitFor();
			const watched = await context.newPage();
			await watched.goto(`${SITE}/live/${SERVER_ID}`, { timeout: PAGE_MS });
			await board(watched).waitFor();
			return { context, list, watched, where };
		})
	);

	await Promise.all(
		looks.map(async ({ list, watched, where }) => {
			const inList = (await card(list).innerText()).replace(/\s+/g, " ");
			const onPage = await wordsOf(watched);
			await picture(list, `${where}-1-list`);
			await watched.locator(".lv-squad").scrollIntoViewIfNeeded();
			await picture(watched, `${where}-2-match`);
			await watched.getByTestId("live-scoreboard-open").first().click();
			const score = (await watched.locator("dialog[open]").innerText()).replace(
				/\s+/g,
				" "
			);
			await picture(watched, `${where}-3-scoreboard`);
			await watched.keyboard.press("Escape");
			check(
				/1 of 6 mercs/i.test(inList) &&
					/1 merc, 4 bots/i.test(onPage) &&
					/room for 5 more mercs/i.test(onPage) &&
					/1 merc, 4 bots/i.test(score),
				`${where}: the list says "${/\d of \d mercs/i.exec(inList)?.[0]}", the match page "${/\d mercs?(, \d bots?)?/i.exec(onPage)?.[0]}" and "${/room for \d more mercs?/i.exec(onPage)?.[0]}", the scoreboard "${/\d mercs?(, \d bots?)?/i.exec(score)?.[0]}"`
			);
			const level = /season\s(level\s)?\d+/i.exec(onPage)?.[0];
			check(
				/^season\slevel\s100$/i.test(level ?? ""),
				`${where}: the merc's row in the squad says "${level}"`
			);
		})
	);

	await onPlay().catch((reason) =>
		check(false, `Play and the stream broke off: ${reason}`)
	);

	// A whole minute of the list's timer, an hour off.
	await Promise.all(
		looks.map(async ({ list, where }) => {
			const read = await readTimer(
				list,
				'[data-testid="live-watch-match"] [role="timer"]',
				MINUTE_S
			);
			const real = Math.floor((Date.now() - began) / 1000);
			const off = Math.abs(real - (read.at(-1) ?? 0));
			check(
				Math.min(...steps(read)) >= 0 &&
					Math.max(...steps(read)) <= 3 &&
					longestStop(read) <= 2 &&
					off <= 5,
				`${where}: for ${MINUTE_S} s the list's timer went from ${read[0]} to ${read.at(-1)}, in steps of ${Math.min(...steps(read))} to ${Math.max(...steps(read))} s, and is ${off} s off on a clock an hour fast`
			);
		})
	);

	// Another mission on the same map, wave and squad.
	const titles = await Promise.all(
		looks.map(({ list }) => card(list).locator("b").first().textContent())
	);
	match.missionId = SECOND;
	match.runId = "decoy-2";
	await report();
	const changed = Date.now();
	await Promise.all(
		looks.map(async ({ list, where }, at) => {
			const before = titles[at] ?? "";
			await list.waitForFunction(
				(old) =>
					document.querySelector('[data-testid="live-watch-match"] b')
						?.textContent !== old,
				before
			);
			const seconds = Math.round((Date.now() - changed) / 1000);
			const now = await card(list).locator("b").first().textContent();
			check(
				seconds <= 10 && now !== before,
				`${where}: the list went from "${before}" to "${now}" in ${seconds} s`
			);
		})
	);

	// The answer about wave 3 comes after the one about wave 4.
	const waves = looks.map(({ watched }) => watched.locator(".lv-clock b"));
	await Promise.all(looks.map(({ watched }) => spoil(watched, WATCH, "slow")));
	match.wave = 3;
	await report();
	await pause(2000);
	await Promise.all(looks.map(({ watched }) => spoil(watched, WATCH, null)));
	match.wave = 4;
	await report();
	const seen: string[][] = looks.map(() => []);
	for (let i = 0; i < 12; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one look a second.
		await pause(1000);
		for (const [at, wave] of waves.entries()) {
			seen[at]?.push((await wave.innerText()).replace(/\s+/g, " ").trim());
		}
	}
	for (const [at, { where }] of looks.entries()) {
		const kept = (seen[at] ?? []).slice(4).map((text) => text.slice(0, 1));
		check(
			kept.every((wave) => wave === "4"),
			`${where}: with a slow answer about wave 3 behind it, the match page shows wave ${[...new Set(kept)].join(", ")}`
		);
	}

	// The server stops reporting.
	clearInterval(sending);
	await Promise.all(
		looks.map(async ({ watched, where }) => {
			const read = await readTimer(
				watched,
				'[data-testid="live-board"] .lv-clock [role="timer"]',
				LOST_S
			);
			const lamp = await watched.locator(".lv-lamp").innerText();
			await picture(watched, `${where}-5-lost`);
			check(
				Math.min(...steps(read)) >= 0 && /signal lost/i.test(lamp),
				`${where}: "${lamp}" ${LOST_S} s after the last report, and the timer went from ${read[0]} to ${read.at(-1)} without a step back`
			);
		})
	);

	// An old "nobody here" of the match before, then a new one.
	const fresh = await report();
	const old = await report({
		players: [],
		syncedAt: new Date(Date.now() - 20_000).toISOString(),
	});
	const [one] = looks;
	await one?.list.reload({ timeout: PAGE_MS });
	const stays = await one?.list
		.locator('[data-testid="live-watch-match"]')
		.waitFor()
		.then(() => true)
		.catch(() => false);
	const empty = await report({ players: [] });
	const gone = await one?.list
		.getByTestId("live-watch-quiet")
		.waitFor()
		.then(() => true)
		.catch(() => false);
	check(
		fresh === 202 && old === 409 && stays === true && empty === 202 && gone === true,
		`an old empty report gets ${old} and the match ${stays ? "stays" : "is gone"}; a new one gets ${empty} and the match ${gone ? "goes" : "stays"}`
	);
	await Promise.all(looks.map(({ context }) => context.close()));
}

await run().catch((reason) => check(false, `the check broke off: ${reason}`));
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(failed === 0 ? 0 : 1);
