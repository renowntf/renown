// Two made-up mercs in one party, one at a desk and one on a phone: does each
// see where the other one's merc looks, in the lobby and on the end screen
// (apps/web/src/components/squad/use-lineup-looks.ts)? Points far left and far
// right on one screen and takes a picture of both each time.
//
//   gh workflow run signed-in.yml -f check=look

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
const STAND_MS = 120_000;
const TURN_MS = 5000;
const STEP_MS = 400;

interface Seat {
	/** The looks this screen sent, with the API's answer. */
	looks: string[];
	name: string;
	page: Page;
	touch: boolean;
}

const rows: string[] = [];
function say(line: string): void {
	rows.push(line);
	console.log(line);
}

/** Waits until every merc of the line-up stands in 3D. */
async function standing({ name, page }: Seat): Promise<void> {
	const started = Date.now();
	await page.waitForFunction(
		() => {
			const squad = document.querySelector(".sq[data-mode='3d']");
			const drawn = squad?.querySelectorAll(".sq-fig[data-drawn=true]");
			return (drawn?.length ?? 0) >= 2;
		},
		undefined,
		{ timeout: STAND_MS }
	);
	say(
		`${name}: both mercs stand after ${Math.round((Date.now() - started) / 1000)} s`
	);
}

/** Points at one side of the line-up until both pictures are taken. */
async function point(
	from: Seat,
	side: "left" | "right",
	all: Seat[],
	tag: string
) {
	const box = await from.page.locator(".sq__set").first().boundingBox();
	const size = from.page.viewportSize();
	if (!(box && size)) {
		throw new Error("No line-up on the screen");
	}
	const x = side === "left" ? 12 : size.width - 12;
	const y = Math.min(size.height - 90, box.y + box.height * 0.35);
	const before = from.looks.length;
	// A real finger, which rests long enough not to be a tap on anything.
	const finger = from.touch
		? await from.page.context().newCDPSession(from.page)
		: null;
	let on = true;
	const hold = (async () => {
		for (let i = 0; on; i += 1) {
			const nudged = x + (side === "left" ? i % 3 : -(i % 3));
			if (finger) {
				// biome-ignore lint/performance/noAwaitInLoops: a held pointer.
				await finger.send("Input.dispatchTouchEvent", {
					touchPoints: [{ x: nudged, y }],
					type: "touchStart",
				});
				await from.page.waitForTimeout(STEP_MS * 2);
				await finger.send("Input.dispatchTouchEvent", {
					touchPoints: [],
					type: "touchCancel",
				});
			} else {
				await from.page.mouse.move(nudged, y);
			}
			await from.page.waitForTimeout(STEP_MS);
		}
	})();
	await from.page.waitForTimeout(TURN_MS);
	for (const seat of all) {
		const file = `${tag}-${from.name}-points-${side}-seen-on-${seat.name}.png`;
		// biome-ignore lint/performance/noAwaitInLoops: one picture at a time.
		await seat.page.screenshot({
			path: join(folder, file),
			timeout: STAND_MS,
		});
	}
	on = false;
	await hold;
	say(
		`${tag}, ${from.name} points ${side}: sent ${JSON.stringify(from.looks.slice(before))}`
	);
}

const stack = await startStack();
const browser = await openBrowser(stack);
let failed = false;
try {
	const desk = stack.merc(1, "Test Merc Desk");
	const hand = stack.merc(2, "Test Merc Phone");
	const seats: Seat[] = [];
	for (const [merc, size, name] of [
		[desk, DESKTOP, "desktop"],
		[hand, PHONE, "phone"],
	] as const) {
		// biome-ignore lint/performance/noAwaitInLoops: one sign-in at a time.
		const context = await openScreen(browser, size);
		const page = await signIn(context, merc);
		const looks: string[] = [];
		page.on("response", (response) => {
			if (response.url().endsWith("/api/renown/party/look")) {
				looks.push(
					`${response.status()} ${response.request().postData() ?? ""}`
				);
			}
		});
		seats.push({ looks, name, page, touch: name === "phone" });
		say(`${name}: signed in as ${merc.name} (${merc.steamId}), at ${page.url()}`);
	}
	const [first, second] = seats as [Seat, Seat];

	const { party } = await ask<{ party: { code: string } }>(
		first.page,
		"/api/renown/party/create",
		{}
	);
	const joined = await ask<{ party: { members: unknown[] } }>(
		second.page,
		"/api/renown/party/join",
		{ code: party.code }
	);
	say(`Party of ${joined.party.members.length}, joined by its invite code`);
	await ask(first.page, "/api/renown/party/class", { playerClass: "heavy" });
	await ask(second.page, "/api/renown/party/class", { playerClass: "medic" });

	const runId = `signed-in-${Date.now()}`;
	for (const [merc, classId, damage] of [
		[desk, "heavy", 91_250],
		[hand, "medic", 12_400],
	] as const) {
		// biome-ignore lint/performance/noAwaitInLoops: one report at a time.
		const answer = await stack.sync(merc, {
			playerClass: classId,
			run: {
				classId,
				completed: true,
				damage,
				ducksEarned: 0,
				durationSeconds: 1260,
				healing: classId === "medic" ? 48_300 : 0,
				missionId: "mvm_decoy_advanced",
				robots: classId === "heavy" ? 212 : 24,
				runId,
				stars: 3,
				wave: 6,
				waveStars: [],
			},
		});
		say(`${merc.name}: run report ${answer.status}`);
		if (!answer.ok) {
			throw new Error(await answer.text());
		}
	}

	for (const [tag, path] of [
		["lobby", "/"],
		["end-screen", `/match?runId=${runId}`],
	] as const) {
		for (const seat of seats) {
			// biome-ignore lint/performance/noAwaitInLoops: one page at a time.
			await seat.page.goto(`${SITE}${path}`, { timeout: STAND_MS });
			if (seat.touch) {
				// A phone's lobby draws its mercs once the page is used.
				await seat.page.waitForTimeout(3000);
				await seat.page.touchscreen.tap(4, 400);
			}
			await seat.page.screenshot({
				path: join(folder, `${tag}-${seat.name}-opened.png`),
				timeout: STAND_MS,
			});
			await seat.page.locator(".sq__set").first().scrollIntoViewIfNeeded();
			await standing(seat);
		}
		for (const seat of seats) {
			// biome-ignore lint/performance/noAwaitInLoops: one side at a time.
			await point(seat, "left", seats, tag);
			await point(seat, "right", seats, tag);
		}
	}
} catch (error) {
	failed = true;
	say(`FAILED: ${(error as Error).stack}`);
	const open = browser.contexts().flatMap((context) => context.pages());
	for (const [index, page] of open.entries()) {
		// biome-ignore lint/performance/noAwaitInLoops: one picture at a time.
		await page
			.screenshot({ path: join(folder, `failed-${index}.png`) })
			.catch(() => undefined);
	}
} finally {
	writeFileSync(join(folder, "report.txt"), `${rows.join("\n")}\n`);
	await browser.close();
	stack.close();
}
process.exit(failed ? 1 : 0);
