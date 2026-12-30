// Staff and creator applications from start to end (renown.tf/apply): a merc
// at a desk applies as moderator, one on a phone as creator. A made-up admin
// sets up two-step sign-in, accepts the first at a desk, signs in again on a
// phone and declines the second with a reason. Both mercs then read their
// answer. Everything goes through the site's own buttons. Only the hours (a
// game server's report), the age of the accounts and the admin's role are
// given, in this run's empty database.
//
//   gh workflow run signed-in.yml -f check=apply

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";

import { authenticator } from "../authenticator";
import { look, stamp, stillLoading } from "../site-shots-look.mjs";
import {
	ask,
	DESKTOP,
	openBrowser,
	openScreen,
	PHONE,
	signIn,
} from "./browser";
import { openRecords } from "./records";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const WAIT_MS = 60_000;
const LOADED_MS = 20_000;
const QUIET_MS = 1500;
const HOUR = 3600;
const PENDING =
	"Your application waits for an answer. You can have one at a time.";
const REFUSED = "You already have an application that waits for an answer";
const AGAIN = "You can apply for this role again on";
const NOTE = "Welcome. An admin adds you to the team this week.";
const REASON = "The link shows one map without a mission. Finish it first.";

const SENT = {
	creator: {
		text: "I make maps for Mann vs. Machine. The newest one has six waves and two bomb paths.",
		work: "https://steamcommunity.com/sharedfiles/filedetails/?id=1",
	},
	mod: {
		text: "I play most evenings and stay calm in the chat. I would answer reports from Europe.",
		work: "",
	},
} as const;
type Role = keyof typeof SENT;

interface Seat {
	merc: Merc;
	/** The start of this screen's pictures. */
	name: "desktop" | "phone";
	page: Page;
	role: Role;
}

const rows: string[] = [];
function say(line: string): void {
	rows.push(line);
	console.log(line);
}

/** One thing this check is about: said in the report, and wrong ends it. */
function must(right: boolean, what: string): void {
	if (!right) {
		throw new Error(`Not so: ${what}`);
	}
	say(`ok    ${what}`);
}

const byId = (page: Page, id: string) => page.locator(`[data-testid="${id}"]`);

async function shown(place: Locator): Promise<Locator> {
	await place.waitFor({ timeout: WAIT_MS });
	return place;
}

async function press(place: Locator): Promise<void> {
	await place.click({ timeout: WAIT_MS });
}

/** A picture with this part of the page in the middle of the screen. */
async function shot(page: Page, name: string, part?: Locator): Promise<void> {
	await page
		.waitForFunction(`(${stillLoading})() === 0`, undefined, {
			timeout: LOADED_MS,
		})
		.catch(() => say(`      ${name}: still loading when taken`));
	await part?.evaluate((node) => node.scrollIntoView({ block: "center" }));
	await page.waitForTimeout(QUIET_MS);
	const { brokenImages, sideways } = await page.evaluate(look);
	if (brokenImages.length > 0) {
		say(`      ${name}: broken images ${brokenImages.join(" | ")}`);
	}
	if (sideways > 0) {
		say(`      ${name}: WIDER than the screen by ${sideways}px`);
	}
	await page.evaluate(stamp);
	await page.screenshot({
		path: join(folder, `${name}.png`),
		timeout: WAIT_MS,
	});
}

/** The Play screen takes presses long before its last picture is in. */
async function openPlay(page: Page): Promise<void> {
	await page.goto(SITE, { timeout: WAIT_MS, waitUntil: "domcontentloaded" });
	await shown(byId(page, "system-menu-button"));
}

/** Signs in and goes on to Play, by the logo of the page behind the form. */
async function enter(...way: Parameters<typeof signIn>): Promise<Page> {
	const page = await signIn(...way);
	await press(page.locator(".rn-solo__logo"));
	await shown(byId(page, "system-menu-button"));
	return page;
}

/** Opens the apply page from the menu, and the key of the merc's role. */
async function openApply({ page, role }: Seat): Promise<void> {
	await press(byId(page, "system-menu-button"));
	await press(
		byId(page, "menu-pages").getByRole("link", {
			name: "Apply as staff or creator",
		})
	);
	await page.waitForURL((url) => url.pathname === "/apply", {
		timeout: WAIT_MS,
	});
	await press(byId(page, `apply-role-${role}`));
	await shown(byId(page, "apply-needs"));
}

const metOf = (page: Page) =>
	byId(page, "apply-needs")
		.locator("li")
		.evaluateAll((lines) =>
			lines.map((line) => line.getAttribute("data-met") === "true")
		);

async function fillForm(page: Page, role: Role): Promise<Locator> {
	const form = await shown(byId(page, "apply-form"));
	await form.locator('textarea[name="text"]').fill(SENT[role].text);
	if (SENT[role].work) {
		await form.locator('input[name="work"]').fill(SENT[role].work);
	}
	return form;
}

const send = (form: Locator) =>
	press(form.getByRole("button", { name: "Send application" }));

/** Applies, and tries for a second open application from a second tab. */
async function apply(seat: Seat): Promise<void> {
	const { name, page, role } = seat;
	const other: Role = role === "mod" ? "creator" : "mod";
	await page.reload({ timeout: WAIT_MS });
	await shown(byId(page, "apply-needs"));
	const met = await metOf(page);
	must(
		met.length === 3 && met.every(Boolean),
		`${name}: all three needs have a tick once the merc has the hours and the days`
	);

	// Both tabs have a form, as nothing is sent yet.
	const second = await page.context().newPage();
	await second.goto(`${SITE}/apply?role=${other}`, { timeout: WAIT_MS });
	const late = await fillForm(second, other);

	await page.bringToFront();
	const form = await fillForm(page, role);
	await shot(page, `${name}-2-form`, form);
	await send(form);
	const own = await shown(byId(page, "apply-own").locator("li"));
	must(
		(await own.getAttribute("data-status")) === "open" &&
			(await byId(page, "apply-state").innerText()) === PENDING,
		`${name}: the ${role} application is sent and waits for staff`
	);
	await shot(page, `${name}-3-sent`, own);

	await second.bringToFront();
	await send(late);
	const problem = await shown(late.getByRole("alert"));
	must(
		(await problem.innerText()).startsWith(REFUSED),
		`${name}: a second open application is refused: "${await problem.innerText()}"`
	);
	await shot(second, `${name}-4-second-refused`, problem);
	await second.reload({ timeout: WAIT_MS });
	await shown(byId(second, "apply-state"));
	must(
		(await byId(second, "apply-form").count()) === 0 &&
			(await byId(second, "apply-own").locator("li").count()) === 1,
		`${name}: the other role has no form while the first one waits, and one application is kept`
	);
	await second.close();
	await page.bringToFront();
}

/** Sets up two-step sign-in in place of the admin page, as staff do. */
async function setUpStep(page: Page, merc: Merc) {
	const door = await shown(byId(page, "admin-step"));
	const turnOn = await shown(
		door.getByRole("button", { exact: true, name: "Turn on" })
	);
	await shot(page, "staff-desktop-1-two-step-asked");
	await press(turnOn);
	await door.locator('input[name="password"]').fill(merc.password);
	await press(door.getByRole("button", { name: "Continue" }));
	const key = await shown(door.locator(".rn-sec__secret code"));
	const nextCode = authenticator(await key.innerText());
	await door.locator('input[name="totp"]').fill(await nextCode());
	await press(door.getByRole("button", { name: "Turn it on" }));
	await press(door.getByRole("button", { name: "I saved them" }));
	return nextCode;
}

/** Reads one application in the queue, answers it and sees it go. */
async function answer(
	page: Page,
	seat: Seat,
	tag: string,
	accept: boolean
): Promise<void> {
	const { merc, role } = seat;
	const queue = await shown(byId(page, "review-queue"));
	const row = await shown(
		byId(page, "review-row").filter({ hasText: merc.name })
	);
	const words = await row.innerText();
	must(
		words.includes(SENT[role].text) &&
			words.includes(SENT[role].work) &&
			words.includes(merc.steamId),
		`${tag}: the queue shows what ${merc.name} wrote`
	);
	await shot(page, `${tag}-2-queue`, row);
	await press(row.locator(`[data-testid="review-${accept ? "accept" : "decline"}"]`));
	const sheet = await shown(byId(page, "review-answer"));
	const verb = accept ? "Accept" : "Decline";
	const go = sheet.getByRole("button", { exact: true, name: verb });
	if (!accept) {
		await press(go);
		must(
			(await (await shown(sheet.getByRole("alert"))).innerText()).startsWith(
				"Say why"
			),
			`${tag}: a decline without a reason is not sent`
		);
	}
	await sheet.locator('textarea[name="reason"]').fill(accept ? NOTE : REASON);
	await shot(page, `${tag}-3-${verb.toLowerCase()}`);
	await press(go);
	const said = await shown(queue.locator(".rn-staff__message"));
	must(
		(await said.innerText()) ===
			`${merc.name}: ${accept ? "accepted" : "declined"}.`,
		`${tag}: "${await said.innerText()}"`
	);
	await row.waitFor({ state: "detached", timeout: WAIT_MS });
	await shot(page, `${tag}-4-answered`);
}

/** The merc comes back to Play and sees the answer on the apply page. */
async function readAnswer(seat: Seat, accepted: boolean): Promise<void> {
	const { name, page } = seat;
	const word = accepted ? "accepted" : "declined";
	await openPlay(page);
	await openApply(seat);
	const own = await shown(byId(page, "apply-own").locator("li"));
	must(
		(await own.getAttribute("data-status")) === word &&
			(await own.locator(".ap-own__reason").innerText()).includes(
				accepted ? NOTE : REASON
			),
		`${name}: the apply page says ${word}, with staff's words`
	);
	const state = await shown(byId(page, "apply-state"));
	must(
		(await state.innerText()).startsWith(AGAIN) &&
			(await byId(page, "apply-form").count()) === 0,
		`${name}: "${await state.innerText()}"`
	);
	await shot(page, `${name}-5-${word}`, own);
}

/** The bell has the answer too, and a press on it opens the apply page. */
async function readBell({ name, page, role }: Seat, accepted: boolean) {
	const word = accepted ? "accepted" : "declined";
	await openPlay(page);
	await press(byId(page, "notification-bell"));
	const line = await shown(
		page.locator(".nt-list .nt-row__open").filter({ hasText: word })
	);
	must(
		(await line.innerText()).includes(accepted ? NOTE : REASON),
		`${name}: the bell says that it was ${word}, with staff's words`
	);
	await shot(page, `${name}-6-bell`);
	await press(line);
	await page
		.waitForURL((url) => url.pathname === "/apply", { timeout: WAIT_MS })
		.catch(() => undefined);
	must(
		new URL(page.url()).pathname === "/apply",
		`${name}: a press on the answer in the bell opens the apply page`
	);
	await shown(byId(page, "apply-own").locator("li"));
	const open = byId(page, `apply-role-${role}`);
	must(
		(await open.getAttribute("aria-current")) === "page",
		`${name}: and the open role there is ${role}`
	);
	await shot(page, `${name}-7-from-the-bell`);
}

const stack = await startStack();
const records = await openRecords();
const browser = await openBrowser(stack);
let failed = false;
try {
	const staff = stack.merc(3, "Test Staff Three");
	await records.admin(staff.userId);
	const seats: Seat[] = [];
	for (const [number, title, size, name, role] of [
		[1, "Test Merc Desk", DESKTOP, "desktop", "mod"],
		[2, "Test Merc Phone", PHONE, "phone", "creator"],
	] as const) {
		const merc = stack.merc(number, title);
		// biome-ignore lint/performance/noAwaitInLoops: one merc at a time.
		const page = await enter(await openScreen(browser, size), merc);
		const seat: Seat = { merc, name, page, role };
		seats.push(seat);
		await openApply(seat);
		must(
			(await metOf(page)).includes(false) &&
				(await byId(page, "apply-form").count()) === 0,
			`${name}: a new merc sees what is missing and has no form`
		);
		await shot(page, `${name}-1-needs`);

		// Enough for both roles: the second application is for the other one.
		const report = await stack.sync(merc, {
			stats: { timePlayedSeconds: 25 * HOUR },
		});
		if (!report.ok) {
			throw new Error(`The hours: ${report.status} ${await report.text()}`);
		}
		await records.older(merc.userId, 45);
		await apply(seat);
	}
	const [first, second] = seats as [Seat, Seat];

	const desk = await enter(await openScreen(browser, DESKTOP), staff);
	await press(byId(desk, "staff-door"));
	const nextCode = await setUpStep(desk, staff);
	await press(byId(desk, "admin-nav-applications"));
	await shown(byId(desk, "review-rows"));
	must(
		(await byId(desk, "review-row").count()) === 2,
		"staff-desktop: two applications wait after two-step sign-in is set up"
	);
	await answer(desk, first, "staff-desktop", true);

	const hand = await enter(await openScreen(browser, PHONE), staff, (page) =>
		shot(page, "staff-phone-1-code").then(nextCode)
	);
	say("ok    staff-phone: signed in with the password and a new app code");
	await press(byId(hand, "system-menu-button"));
	await press(byId(hand, "menu-admin"));
	const slot = byId(hand, "secbar-applications");
	await shown(slot.or(byId(hand, "secbar-more")).first());
	if (await slot.isVisible()) {
		await press(slot);
	} else {
		await press(byId(hand, "secbar-more"));
		await press(byId(hand, "secbar-more-applications"));
	}
	await answer(hand, second, "staff-phone", false);
	must(
		await byId(hand, "review-queue").getByText("Nothing waits.").isVisible(),
		"staff-phone: nothing waits any more"
	);
	await desk.goto(`${SITE}/admin/applications?show=answered`, {
		timeout: WAIT_MS,
	});
	await shown(byId(desk, "review-rows"));
	const done = (await byId(desk, "review-rows").textContent()) ?? "";
	must(
		done.includes(`Accepted by ${staff.name}`) &&
			done.includes(`Declined by ${staff.name}`),
		"staff-desktop: the answered list has both, with who answered"
	);
	await shot(desk, "staff-desktop-5-answered-list");
	// Their screens draw in 3D too: done with, they only slow the others.
	await desk.context().close();
	await hand.context().close();

	await readAnswer(first, true);
	await readAnswer(second, false);
	const refusal = await ask(first.page, "/api/renown/admin/applications").then(
		() => "let in",
		(error: Error) => error.message
	);
	must(
		refusal.includes(": 403 ") &&
			(await byId(first.page, "staff-door").count()) === 0,
		"desktop: an accepted moderator application gives no staff rights by itself"
	);
	await readBell(first, true);
	await readBell(second, false);
	say("All steps passed.");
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
	await records.close();
	stack.close();
}
process.exit(failed ? 1 : 0);
