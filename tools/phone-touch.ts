// What a finger does on a phone, for phone-drawers.ts (#1225): a drawer is
// pulled up to nearly the whole screen, down to half and shut; its handle
// does the same; typing makes it tall; its footer is in sight at both
// heights; a short one keeps its height. A swipe goes to the next tab or the
// next robot, a held row opens its menu, and a pull at the top of Records
// loads it again. Each starts on the Play screen.

import { join } from "node:path";
import { sleep } from "bun";
import { button, OPEN, PHONE, type Phone, same } from "./phone-browser";

/** A height has settled, and a screen has come in, after this. */
const REST_MS = 900;
const HALF = PHONE.height / 2;
/** Less than this much of a drawer more is not "taller". */
const MORE = 60;

const TOP = `[...document.querySelectorAll('${OPEN}')].at(-1)`;
const part = (name: string) =>
	`${TOP}.querySelector('[data-slot$="-${name}"]')`;
const BODY = part("body");
const HANDLE = part("handle");

interface Stand {
	bottom: number;
	/** The footer's lower edge; null without one. */
	footer: number | null;
	height: number;
	level: string;
	scrolled: number;
}

/** How the top drawer stands, once it is still. */
async function stands(phone: Phone): Promise<Stand> {
	await phone.until(TOP, "a drawer");
	await sleep(REST_MS);
	return phone.read<Stand>(
		`(() => { const top = ${TOP}; const box = top.getBoundingClientRect(); const foot = ${part("footer")}?.getBoundingClientRect(); return { bottom: box.bottom, footer: foot && foot.height > 0 ? foot.bottom : null, height: box.height, level: top.dataset.level, scrolled: ${BODY}.scrollTop }; })()`
	);
}

function isHalf(at: Stand, what: string) {
	same(at.level, "half", `${what}: its level`);
	same(at.height <= HALF + 1, true, `${what}: half of the screen at most`);
}

function isTall(at: Stand, half: Stand, what: string) {
	same(at.level, "full", `${what}: its level`);
	same(at.height > half.height + MORE, true, `${what}: taller than at half`);
	same(at.bottom <= PHONE.height, true, `${what}: on the screen`);
}

function footerShows(at: Stand, what: string) {
	same(
		at.footer !== null && at.footer <= PHONE.height,
		true,
		`${what}: the footer is in sight`
	);
}

/** What `code` counts, once a page that is still coming in adds no more. */
async function quiet(phone: Phone, code: string): Promise<number> {
	let count = -1;
	let next = await phone.read<number>(code);
	while (count !== next) {
		count = next;
		// biome-ignore lint/performance/noAwaitInLoops: waits for the page.
		await sleep(REST_MS * 2);
		next = await phone.read<number>(code);
	}
	return count;
}

const picked = (row: string) =>
	`document.querySelector('${row} [aria-selected="true"]')?.textContent`;

export function touchChecks(
	site: string,
	pictures: string | null
): Record<string, (phone: Phone) => Promise<void>> {
	async function picture(phone: Phone, name: string) {
		if (pictures) {
			await phone.shot(join(pictures, `${name}.png`));
		}
	}

	return {
		"A drawer with a footer is pulled up, down and shut": async (phone) => {
			await phone.tap(
				`document.querySelector('[data-testid="lobby-dock"]')`,
				"Mission details"
			);
			const half = await stands(phone);
			isHalf(half, "as it opens");
			footerShows(half, "at half");
			await picture(phone, "touch-footer-half");
			await phone.drag(BODY, { y: -300 });
			const tall = await stands(phone);
			isTall(tall, half, "pulled up");
			same(tall.scrolled, 0, "the content did not scroll with it");
			footerShows(tall, "pulled up");
			await picture(phone, "touch-footer-tall");
			await phone.drag(HANDLE, { y: 200 });
			isHalf(await stands(phone), "pulled down");
			await phone.drag(HANDLE, { y: 260 });
			await phone.until(`!(${TOP})`, "a second pull that shuts it");
		},
		"A long list scrolls once its drawer is tall": async (phone) => {
			await phone.tap(
				`document.querySelector('[data-testid="lobby-dock"]')`,
				"Mission details"
			);
			await phone.tap(button("Pick missions", OPEN), "Pick missions");
			await phone.until(
				`document.querySelector('${OPEN} .jb-item')`,
				"the missions"
			);
			const half = await stands(phone);
			isHalf(half, "the list as it opens");
			await picture(phone, "touch-long-half");
			await phone.tap(HANDLE, "the handle");
			const tall = await stands(phone);
			isTall(tall, half, "after a tap on the handle");
			await picture(phone, "touch-long-tall");
			await phone.drag(BODY, { y: -300 });
			const read = await stands(phone);
			same(read.level, "full", "still tall");
			same(read.scrolled > 0, true, "the list scrolled");
			await phone.drag(BODY, { y: 120 });
			same((await stands(phone)).level, "full", "a pull inside the list");
			await phone.read(`${BODY}.scrollTo({ top: 0, behavior: "instant" })`);
			await phone.drag(BODY, { y: 250 });
			isHalf(await stands(phone), "a pull from the top of the list");
			await phone.tap(HANDLE, "the handle");
			await phone.tap(button("Modifiers", OPEN), "Modifiers");
			isHalf(await stands(phone), "a second drawer as it opens");
			await phone.back();
			await phone.until(
				`document.querySelectorAll('${OPEN}').length === 1`,
				"the first drawer again"
			);
			same((await stands(phone)).level, "full", "it is as tall as it was");
		},
		"A short drawer keeps its height": async (phone) => {
			await phone.open(`${site}admin/applications`);
			await phone.tap(
				`document.querySelector('[data-testid="review-decline"]')`,
				"Decline"
			);
			const short = await stands(phone);
			isHalf(short, "a short drawer");
			same(await phone.read(`${HANDLE}.tagName`), "SPAN", "no second height");
			await picture(phone, "touch-short");
			await phone.drag(HANDLE, { y: -200 });
			same((await stands(phone)).height, short.height, "its height");
		},
		"Typing in a drawer makes it tall": async (phone) => {
			await phone.tap(
				`document.querySelector('[data-testid="party-join-open"]')`,
				"Join"
			);
			const field = `document.querySelector('${OPEN} [data-testid="party-join-input"]')`;
			await phone.until(field, "the party");
			const half = await stands(phone);
			isHalf(half, "the party as it opens");
			await phone.tap(field, "Party code");
			same((await stands(phone)).level, "full", "with the field in use");
			const box = `${field}.getBoundingClientRect()`;
			same(
				await phone.read(`${box}.top >= 0 && ${box}.bottom < ${HALF}`),
				true,
				"the field is over where the keyboard comes"
			);
			await picture(phone, "touch-typing");
		},
		"A swipe goes to the next tab and back": async (phone) => {
			await phone.open(`${site}contracts#drawer`);
			const tab = picked('[aria-label="Contracts"]');
			await phone.until(tab, "the tabs");
			await sleep(REST_MS);
			const stage = `document.querySelector("#cx-panel")`;
			const first = await phone.read<string>(tab);
			await phone.drag(stage, { x: -160 });
			await phone.until(
				`${tab}.startsWith("Daily duty")`,
				"the tab after the Drawer"
			);
			await sleep(REST_MS);
			await picture(phone, "touch-tab");
			await phone.drag(stage, { x: 160 });
			await phone.until(
				`${tab} === ${JSON.stringify(first)}`,
				"the Drawer again"
			);
		},
		"A swipe goes to the next robot": async (phone) => {
			await phone.open(`${site}items#book`);
			// The chapter is at the far end of a row that is still coming in.
			const enemies = `[...document.querySelectorAll('.cb-tabs [role="tab"]')].find((el) => el.textContent.startsWith("Enemies"))`;
			await phone.until(enemies, "Enemies");
			await phone.read(`${enemies}.click()`);
			await phone.tap(
				`[...document.querySelectorAll(".cb-mount")].find((el) => el.getAttribute("aria-label").startsWith("Scout,"))`,
				"Scout"
			);
			const half = await stands(phone);
			footerShows(half, "Previous and Next");
			const name = `${TOP}.querySelector(".rb-file__title").textContent`;
			same(await phone.read(name), "Scout", "the robot");
			await picture(phone, "touch-robot");
			await phone.drag(part("header"), { x: -160 });
			await phone.until(`${name} !== "Scout"`, "the next robot");
			await picture(phone, "touch-robot-next");
			await phone.tap(
				`${TOP}.querySelector('[data-step="-1"]')`,
				"Previous"
			);
			await phone.until(`${name} === "Scout"`, "the robot before it");
		},
		"A held row opens its menu": async (phone) => {
			// The stand-in API has no chat, so a row of this check's own.
			await phone.read(
				`void (() => { const row = document.createElement("div"); row.id = "held"; row.dataset.hold = ""; row.style.cssText = "position:fixed;inset:200px 20px auto;height:80px;z-index:999;background:#333"; row.innerHTML = '<span>A line</span><button data-hold-menu hidden></button>'; window.opened = 0; window.pressed = 0; row.lastChild.addEventListener("click", (event) => { event.stopPropagation(); window.opened += 1; }); row.addEventListener("click", () => { window.pressed += 1; }); document.querySelector(".rn-app").append(row); })()`
			);
			const counts = "[window.opened, window.pressed]";
			const row = `document.querySelector("#held")`;
			await phone.tap(row, "a row");
			same(await phone.read(counts), [0, 1], "a tap is a tap");
			await phone.drag(row, {}, 700);
			await sleep(REST_MS);
			same(await phone.read(counts), [1, 1], "held, its menu only");
		},
		"A pull at the top of Records loads it again": async (phone) => {
			await phone.open(`${site}records`);
			await phone.until(
				`document.querySelector("[data-reload]")?.getClientRects().length`,
				"Load again"
			);
			await sleep(REST_MS);
			await phone.read(
				`void (() => { const own = window.fetch; window.asked = 0; window.fetch = (...call) => { if (String(call[0]?.url ?? call[0]).includes("/api/renown/timer")) { window.asked += 1; } return own(...call); }; })()`
			);
			const asked = "window.asked";
			const before = await quiet(phone, asked);
			const page = `document.querySelector(".rn-view")`;
			await phone.drag(page, { y: 60 });
			await sleep(REST_MS);
			same(await phone.read(asked), before, "a short pull does nothing");
			await phone.drag(page, { y: 180 });
			same(
				await phone.read(
					`document.querySelector('[data-testid="pull"]').dataset.state`
				),
				"busy",
				"the mark turns"
			);
			await picture(phone, "touch-pull");
			await phone.until(`${asked} > ${before}`, "the records asked again");
		},
	};
}
