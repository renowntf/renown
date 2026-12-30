// Opens the site on a phone-sized touch screen and follows every way from one
// bottom drawer to the next: Mission details to Pick missions and on to
// Modifiers, Taunts to the try-on panel, the menu to
// Matchmaking settings and to a page; the bell to the page of a notice; the
// stat picker and the ID card of
// your own profile; an application sent and one declined; a Workshop item
// sent and one accepted; the list of a private server; and Find a game. The
// second drawer must stay, stand on
// the screen, and leave with Back on its own (#175).
//
//   bun tools/phone-drawers.ts [folder for pictures]
//
// It starts the site (next dev) and the stand-in API (dev-mock-api.ts) by
// itself. PHONE_URL=<address> checks a site that already runs instead. Needs
// Chrome (CHROME=<path> when it is not in the usual place).

import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { sleep } from "bun";
import { PHONE, type Phone, startPhone } from "./phone-browser";

const ROOT = resolve(import.meta.dir, "..");
const pictures = process.argv[2] ? resolve(process.argv[2]) : null;
const site = process.env.PHONE_URL ?? "http://localhost:3001/";
/** A drawer that another one shuts is gone within this time. */
const SETTLE_MS = 2500;
/** A runner has no graphics card: the first 3D picture of a page can hold the
 * whole browser up for seconds, with a drawer half way in (#322). A drawer
 * that is not right yet gets this much longer. */
const SLOW_MS = 12_000;

const OPEN = '[data-mode="drawer"][data-open]';
/** The open drawers' names, the top one last. */
const NAMES = `[...document.querySelectorAll('${OPEN}')].map((el) => (document.getElementById(el.getAttribute("aria-labelledby") ?? "")?.textContent ?? "").trim())`;
const DOCK = `document.querySelector('[data-testid="lobby-dock"]')`;

/** The profile of the stand-in API's signed-in merc. */
const MY_PROFILE = "/records/player/76561198000000001";
const EDIT_STATS = `document.querySelector('[data-testid="profile-stats-edit"]')`;

/** The button or link whose words are `words`, in `within`. */
function button(words: string, within = "body"): string {
	return `[...document.querySelectorAll('${within} button, ${within} a')].find((el) => el.textContent.trim().endsWith(${JSON.stringify(words)}) && el.getClientRects().length > 0)`;
}
/** The same, in an open drawer. */
const inDrawer = (words: string) => button(words, OPEN);

function same(got: unknown, want: unknown, what: string) {
	if (JSON.stringify(got) !== JSON.stringify(want)) {
		throw new Error(
			`${what}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`
		);
	}
}

/** What is wrong with the open drawers, or null when they are the ones of
 * `want` and the top one stands on the screen. */
async function wrongDrawers(
	phone: Phone,
	want: string[]
): Promise<string | null> {
	const names = await phone.read<string[]>(NAMES);
	if (JSON.stringify(names) !== JSON.stringify(want)) {
		return `wanted ${JSON.stringify(want)}, got ${JSON.stringify(names)}`;
	}
	if (want.length === 0) {
		return null;
	}
	const box = await phone.read<{ bottom: number; top: number }>(
		`(() => { const box = [...document.querySelectorAll('${OPEN}')].at(-1).getBoundingClientRect(); return { bottom: box.bottom, top: box.top }; })()`
	);
	return box.top < 0 || box.bottom > PHONE.height
		? `off the screen, ${JSON.stringify(box)}`
		: null;
}

async function showing(phone: Phone, want: string[], what: string) {
	await sleep(SETTLE_MS);
	const from = Date.now();
	let wrong = await wrongDrawers(phone, want);
	while (wrong) {
		if (Date.now() - from > SLOW_MS) {
			throw new Error(`${what}: ${wrong}`);
		}
		// biome-ignore lint/performance/noAwaitInLoops: polls until the drawer is there.
		await sleep(250);
		wrong = await wrongDrawers(phone, want);
	}
	const late = Date.now() - from;
	if (late > 250) {
		console.log(`late  ${what}: ${SETTLE_MS + late} ms`);
	}
}

const CHECKS: Record<string, (phone: Phone) => Promise<void>> = {
	"A mission is picked from Mission details": async (phone) => {
		await phone.tap(DOCK, "Mission details");
		await phone.tap(inDrawer("Pick missions"), "Pick missions");
		// A stamp with a Queue tick flips it and the list stays open, so more
		// can be picked.
		const tick = `document.querySelector('${OPEN} .jb-item .jb-pick input:not(:disabled)')`;
		// The list comes in after its drawer opens.
		await phone.until(`Boolean(${tick})`, "a mission with a Queue tick");
		const before = await phone.read<boolean>(`${tick}.checked`);
		await phone.tap(
			`${tick}.closest(".jb-item").querySelector(".jb-card")`,
			"a mission"
		);
		await phone.until(`${tick}.checked !== ${before}`, "the tick");
		await showing(phone, ["Pick missions"], "after the pick");
		await phone.tap(inDrawer("Close"), "Close");
		await showing(phone, [], "after Close");
		await phone.tap(DOCK, "Mission details");
		await phone.tap(inDrawer("Pick missions"), "Pick missions");
		await phone.until(`Boolean(${tick})`, "the list again");
		same(await phone.read(`${tick}.checked`), !before, "the pick stays");
	},
	"An application is sent": async (phone) => {
		await phone.open(`${site}apply?role=creator`);
		await phone.until(
			`document.querySelectorAll('[data-testid="apply-needs"] [data-met="true"]').length === 3`,
			"three needs with a tick"
		);
		await phone.read(
			`(() => { for (const [name, words] of ${JSON.stringify([
				["text", "I make maps for parties of six and I test each one on a server."],
				["work", "https://steamcommunity.com/app/440/workshop/"],
			])}) { const el = document.querySelector('[data-testid="apply-form"] [name="' + name + '"]'); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, words); el.dispatchEvent(new Event("input", { bubbles: true })); } })()`
		);
		await phone.tap(button("Send application"), "Send application");
		await phone.until(
			`document.querySelectorAll('[data-testid="apply-own"] [data-status="open"]').length === 1 && !document.querySelector('[data-testid="apply-form"]')`,
			"the application that waits"
		);
		same(
			await phone.read("document.documentElement.scrollWidth"),
			PHONE.width,
			"the page is as wide as the phone"
		);
	},
	"Staff decline an application": async (phone) => {
		await phone.open(`${site}admin/applications`);
		const rows = `document.querySelectorAll('[data-testid="review-row"]').length`;
		await phone.tap(
			`document.querySelector('[data-testid="review-decline"]')`,
			"Decline"
		);
		const before = await phone.read<number>(rows);
		await showing(phone, ["Decline Example Heavy?"], "the reason's drawer");
		await phone.read(
			`(() => { const el = document.querySelector('[data-testid="review-answer"] textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, "Come back with more evenings."); el.dispatchEvent(new Event("input", { bubbles: true })); })()`
		);
		await phone.tap(inDrawer("Decline"), "Decline in the drawer");
		await phone.until(`${rows} === ${before - 1}`, "one less in the queue");
		await showing(phone, [], "after the answer");
	},
	"A Workshop item is sent": async (phone) => {
		await phone.open(`${site}creators/submit`);
		await phone.until(
			`document.querySelector('[data-testid="submit-form"]') !== null`,
			"the form"
		);
		await phone.read(
			`(() => { const el = document.querySelector('[data-testid="submit-form"] [name="link"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "https://steamcommunity.com/sharedfiles/filedetails/?id=1000000009"); el.dispatchEvent(new Event("input", { bubbles: true })); })()`
		);
		await phone.tap(button("Send item"), "Send item");
		await phone.until(
			`document.querySelectorAll('[data-testid="submit-own"] [data-status="open"]').length === 1`,
			"the item that waits"
		);
		same(
			await phone.read("document.documentElement.scrollWidth"),
			PHONE.width,
			"the page is as wide as the phone"
		);
	},
	"Staff accept a Workshop item": async (phone) => {
		await phone.open(`${site}admin/creators`);
		const rows = `document.querySelectorAll('[data-testid="review-row"]').length`;
		await phone.tap(
			`document.querySelector('[data-testid="review-accept"]')`,
			"Accept"
		);
		const before = await phone.read<number>(rows);
		await showing(phone, ["Accept Example Engineer?"], "the answer's drawer");
		await phone.tap(inDrawer("Accept"), "Accept in the drawer");
		await phone.until(`${rows} === ${before - 1}`, "one less in the queue");
		await showing(phone, [], "after the answer");
	},
	"A creator page fits the phone": async (phone) => {
		await phone.open(`${site}creators/76561198000001004`);
		await phone.until(
			`document.querySelectorAll('[data-testid="creator-items"] li').length === 1`,
			"the item staff accepted"
		);
		same(
			await phone.read("document.documentElement.scrollWidth"),
			PHONE.width,
			"the page is as wide as the phone"
		);
	},
	"Matchmaking settings from the menu": async (phone) => {
		await phone.tap(
			`document.querySelector('[data-testid="system-menu-button"]')`,
			"Menu"
		);
		await phone.tap(inDrawer("Matchmaking settings"), "Matchmaking settings");
		await showing(phone, ["Matchmaking settings"], "from the menu");
		await phone.back();
		await showing(phone, [], "after Back");
	},
	"Pick missions from Mission details": async (phone) => {
		await phone.tap(DOCK, "Mission details");
		await phone.tap(inDrawer("Pick missions"), "Pick missions");
		await showing(phone, ["Pick missions"], "from Mission details");
		await phone.tap(inDrawer("Modifiers"), "Modifiers");
		await showing(phone, ["Pick missions", "Possible modifiers"], "Modifiers");
		await phone.back();
		await showing(phone, ["Pick missions"], "Back from Modifiers");
		await phone.back();
		await showing(phone, [], "Back from Pick missions");
		same(await phone.read("location.pathname"), "/", "still on Play");
	},
	"Profile stats and the ID card on your own profile": async (phone) => {
		await phone.open(new URL(MY_PROFILE, site).href);
		await phone.tap(EDIT_STATS, "Edit stats");
		await showing(phone, ["Profile stats"], "from the profile");
		const pick = (name: string) =>
			`[...document.querySelectorAll('${OPEN} .ph-pick')].find((el) => el.querySelector("b").textContent === ${JSON.stringify(name)})`;
		await phone.tap(pick("Personal bests"), "Personal bests");
		await phone.tap(pick("Healing given"), "Healing given");
		await phone.tap(
			`document.querySelector('${OPEN} [aria-label="Move Healing given left"]')`,
			"Move Healing given left"
		);
		await phone.tap(inDrawer("Save"), "Save");
		await showing(phone, [], "after Save");
		const tiles = `[...document.querySelectorAll('[data-testid="profile-stats"] small')].map((el) => el.textContent)`;
		same(await phone.read(tiles), ["Healing", "Personal bests"], "the tiles");
		await phone.tap(
			`document.querySelector('[data-testid="id-card-chip"]')`,
			"Renown ID"
		);
		await showing(phone, ["Renown player"], "from the chip");
		same(
			await phone.read(
				"document.documentElement.scrollWidth <= window.innerWidth"
			),
			true,
			"no sideways scroll"
		);
		if (pictures) {
			await phone.shot(join(pictures, "ID-card.png"));
		}
		await phone.back();
		await showing(phone, [], "after Back");
		same(await phone.read("location.pathname"), MY_PROFILE, "the profile");
	},
	"The menu opens a page": async (phone) => {
		await phone.tap(
			`document.querySelector('[data-testid="system-menu-button"]')`,
			"Menu"
		);
		await phone.tap(inDrawer("Live matches"), "Live matches");
		// A page that is not ready yet keeps the drawer's step back waiting.
		await phone.until('location.pathname === "/live"', "the Live matches page");
		const path = await phone.read("location.pathname");
		await sleep(SETTLE_MS);
		same(await phone.read("location.pathname"), path, "the page stays");
	},
	"A notice in the bell opens its page": async (phone) => {
		await phone.tap(
			`document.querySelector('[data-testid="notification-bell"]')`,
			"the bell"
		);
		await showing(phone, ["Notifications"], "from the bell");
		await phone.tap(
			`[...document.querySelectorAll('${OPEN} .nt-row__open')].find((el) => el.textContent.includes("Creator application"))`,
			"the notice about an application"
		);
		// The drawer's step back must not drop a page that still loads.
		await phone.until('location.pathname === "/apply"', "the Apply page");
		await sleep(SETTLE_MS);
		same(await phone.read("location.pathname"), "/apply", "the page stays");
	},
	"Try on taunts from the taunt menu": async (phone) => {
		// The button stays unseen until the merc stands in 3D, and this Chrome
		// draws no 3D: show it, as on a phone that does.
		const taunt = `document.querySelector(".lb__taunt")`;
		await phone.until(taunt, "Taunt");
		await phone.read(`void (${taunt}.style.visibility = "visible")`);
		await phone.tap(taunt, "Taunt");
		await phone.tap(inDrawer("Try on taunts"), "Try on taunts");
		await sleep(SETTLE_MS);
		same(await phone.read(`(${NAMES}).length`), 1, "the try-on panel is open");
		await phone.back();
		await showing(phone, [], "after Back");
	},
	"A Pass holder opens a private server, adds a merc and closes it": async (
		phone
	) => {
		await phone.open(new URL("/private", site).toString());
		await phone.tap(button("Open a private server"), "Open a private server");
		await phone.until(
			`document.querySelector('[data-testid="private-join"]')`,
			"Join, once the server is ready"
		);
		same(
			await phone.read(
				"document.documentElement.scrollWidth <= window.innerWidth"
			),
			true,
			"nothing wider than the phone"
		);
		await phone.tap(button("Add mercs"), "Add mercs");
		await showing(phone, ["Add mercs"], "from the private server");
		const field = `document.querySelector('${OPEN} [data-testid="private-steam-id"]')`;
		// React hears a value typed through the field's own setter.
		await phone.read(
			`void (() => { const field = ${field}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "76561198000000077"); field.dispatchEvent(new Event("input", { bubbles: true })); })()`
		);
		await phone.tap(
			`[...${field}.form.querySelectorAll("button")].find((el) => !el.disabled)`,
			"Add"
		);
		const rows = `document.querySelectorAll('[data-testid="private-list"] > li').length`;
		await phone.until(`${rows} === 2`, "the merc on the list");
		await phone.back();
		await showing(phone, [], "after Back");
		same(await phone.read("location.pathname"), "/private", "still there");
		await phone.tap(button("Close server"), "Close server");
		await phone.until(
			button("Open a private server"),
			"the offer to open one again"
		);
	},
	// Last: it leaves the merc in the queue.
	"With no drawer open, Find a game queues": async (phone) => {
		const findGame = `[...document.querySelectorAll('[data-testid="queue-button"]')].find((el) => el.getClientRects().length > 0)`;
		const before = await phone.read<string>(`${DOCK}.textContent`);
		// The tap scrolls it into sight, so first: it stands beside the ticket.
		const tops = `[${DOCK}, ${findGame}].map((el) => Math.round(el.getBoundingClientRect().top))`;
		const [ticketTop, buttonTop] = await phone.read<[number, number]>(tops);
		same(buttonTop, ticketTop, "Find a game beside the ticket");
		await phone.tap(findGame, "Find a game");
		await phone.until(
			`!(${findGame}) && ${DOCK}.textContent !== ${JSON.stringify(before)}`,
			"the queue on the Play screen"
		);
		await showing(phone, [], "while it finds a game");
	},
};

function start(command: string[], folder: string, env: object): ChildProcess {
	return spawn(command[0] as string, command.slice(1), {
		cwd: join(ROOT, folder),
		detached: true,
		env: { ...process.env, ...env },
		stdio: ["ignore", "ignore", "inherit"],
	});
}

/** The stand-in API and the site, as a signed-in merc with play open. */
function startSite(): ChildProcess[] {
	return [
		start([process.execPath, "tools/dev-mock-api.ts"], ".", {
			MOCK_PLAY: "open",
			MOCK_PRIVATE: "holder",
			MOCK_RECORDS: "open",
			MOCK_SIGNED_IN: "1",
			MOCK_STAFF: "admin",
		}),
		start([process.execPath, "run", "dev"], "apps/web", {
			NEXT_PUBLIC_SERVER_URL: "http://localhost:8787",
			NEXT_TELEMETRY_DISABLED: "1",
		}),
	];
}

async function main() {
	const started = process.env.PHONE_URL ? [] : startSite();
	let phone: Phone | null = null;
	let failed = 0;
	try {
		for (let i = 0; i < 120; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: polls until the site is up.
			const answer = await fetch(site).catch(() => null);
			if (answer?.ok) {
				break;
			}
			await sleep(1000);
		}
		if (pictures) {
			mkdirSync(pictures, { recursive: true });
		}
		phone = await startPhone();
		for (const [name, check] of Object.entries(CHECKS)) {
			try {
				// biome-ignore lint/performance/noAwaitInLoops: one phone, so one way at a time.
				await phone.open(site);
				await phone.until(DOCK, "the Play screen");
				// The page takes taps once React runs it.
				await sleep(SETTLE_MS);
				await check(phone);
				console.log(`ok    ${name}`);
			} catch (error) {
				failed += 1;
				console.error(`FAIL  ${name}\n      ${String(error)}`);
			}
			if (pictures) {
				await phone.shot(join(pictures, `${name.replaceAll(" ", "-")}.png`));
			}
		}
	} finally {
		phone?.close();
		for (const child of started) {
			if (child.pid) {
				// Its own group: next dev has children of its own.
				process.kill(-child.pid, "SIGTERM");
			}
		}
	}
	console.log(failed > 0 ? `${failed} failed` : "All ways through work");
	process.exit(failed > 0 ? 1 : 0);
}

await main();
