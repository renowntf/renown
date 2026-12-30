// A signed-in merc's browser notifications, from the button to sign-out: the
// merc signs in on the live site, turns them on under Account and closes the
// tab. Another merc joins their party, so the API sends its own message, and
// it must show. Then the merc signs out, a third merc joins, and nothing may
// show. The API is this run's (signed-in/stack.ts), the browser's push
// service is the real one.
//
//   gh workflow run signed-in.yml -f check=push          # Chrome on Linux
//   gh workflow run signed-in.yml -f check=push-phone    # Chrome on Android

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { sleep } from "bun";

import { type Driver, startChrome } from "../push-check-chrome";
import {
	ARRIVE_MS,
	isSitePage,
	listShown,
	poll,
	stopWorker,
	waitShown,
	workerReader,
} from "../push-check-worker";
import { androidShows, phonePicture, shade, startPhoneChrome } from "./phone";
import { openRecords } from "./records";
import {
	API,
	apiFlags,
	type Merc,
	READY_FORM,
	SITE,
	startStack,
} from "./stack";

const [folder = "signed-in", where = "desktop"] = process.argv.slice(2);
const phone = where === "phone";
const PAGE_MS = 60_000;
const SLIDE_MS = 1500;
const TURN_ON_TRIES = 4;

const rows: string[] = [];
let failed = false;
function check(name: string, ok: boolean, saw = ""): void {
	failed ||= !ok;
	const line = `${ok ? "ok    " : "FAILED"} ${name}${saw ? `: ${saw}` : ""}`;
	rows.push(line);
	console.log(line);
}
function must(name: string, ok: boolean, saw = ""): void {
	check(name, ok, saw);
	if (!ok) {
		throw new Error(name);
	}
}

/** A button by its words, as an expression for the page. */
const button = (words: string) =>
	`[...document.querySelectorAll("button")].find((one) => one.textContent.trim() === ${JSON.stringify(words)} && !one.disabled)`;

async function openPage(chrome: Driver, path: string) {
	const tab = await chrome.open(`${SITE}${path}`);
	const page = await chrome.attach(tab);
	/** Waits until the expression gives something. */
	const wait = <T>(code: string, limitMs = PAGE_MS) =>
		poll(() => chrome.read<T | null>(page, code), limitMs);
	return {
		close: () => chrome.closeTab(tab),
		page,
		async picture(name: string) {
			try {
				const { data } = await chrome.send(
					"Page.captureScreenshot",
					{ format: "png" },
					page,
					PAGE_MS
				);
				writeFileSync(join(folder, name), Buffer.from(String(data), "base64"));
			} catch (error) {
				// A page behind another draws nothing on a phone. The picture is
				// for people; the check goes on without it.
				rows.push(`       no picture ${name}: ${(error as Error).message}`);
				if (phone) {
					phonePicture(join(folder, name));
				}
			}
		},
		async press(words: string) {
			const pressed = await wait<boolean>(
				`(() => { const one = ${button(words)}; one?.click(); return Boolean(one); })()`
			);
			must(`The button "${words}" is there`, pressed === true);
		},
		wait,
	};
}

/** Signs in through the site's own form, typed as a merc types. */
async function signIn(chrome: Driver, { email, password }: Merc) {
	const site = await openPage(chrome, "/login");
	await site.wait(READY_FORM);
	// No made-up password may ever go to the live API.
	const health = await site.wait<string>(
		`fetch("${API}/health").then((one) => String(one.status), (error) => String(error))`
	);
	must(
		"The browser's API is the one of this run",
		stack.calls() > 0,
		`${health ?? "no answer"}, ${stack.calls()} calls`
	);
	for (const [id, text] of [
		["email", email],
		["password", password],
	] as const) {
		// biome-ignore lint/performance/noAwaitInLoops: one field after the other.
		await site.wait(
			`(() => { const field = document.getElementById("${id}"); field?.focus(); return document.activeElement === field && field !== null; })()`
		);
		await chrome.send("Input.insertText", { text }, site.page);
	}
	await sleep(SLIDE_MS);
	await site.press("Sign in with email");
	const at = await site.wait<string>(
		`location.pathname === "/login" ? null : location.pathname`
	);
	const said = at
		? null
		: await site.wait<string>(`document.querySelector("main")?.innerText`);
	must(
		"The merc signs in on the live site",
		at !== null,
		at ?? `still /login: ${said}`
	);
	await site.close();
}

/** Turns notifications on with the button of the account page. */
async function turnOn(chrome: Driver) {
	await chrome.allow();
	const account = await openPage(chrome, "/account");
	let on: boolean | null = null;
	for (let i = 0; i < TURN_ON_TRIES && !on; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: a new profile's first tries can fail.
		await account.press("Turn on in this browser");
		on = await account.wait<boolean>(
			`Boolean(${button("Turn off in this browser")})`,
			ARRIVE_MS
		);
	}
	await account.picture(`${where}-account-turned-on.png`);
	must("Account says notifications are on in this browser", on === true);
	await account.close();
}

const stack = await startStack();
const records = await openRecords();
const chrome = phone
	? await startPhoneChrome()
	: await startChrome("chrome", apiFlags(stack));
try {
	rows.push(`${chrome.version}, ${phone ? "Android emulator" : "Linux"}`);
	const leader = stack.merc(1, "Test Merc One");
	const second = stack.merc(2, "Test Merc Two");
	const third = stack.merc(3, "Test Merc Three");
	await signIn(chrome, leader);
	await turnOn(chrome);
	check(
		"The API knows the browser",
		(await records.browsers(leader.userId)) === 1
	);

	const asLeader = await stack.away(leader);
	const { party } = (await asLeader("/api/renown/party/create", {})) as {
		party: { code: string };
	};
	const join2 = await stack.away(second);
	const join3 = await stack.away(third);

	const closeSite = async () => {
		const pages = (await chrome.targets()).filter(isSitePage);
		await Promise.all(pages.map(({ targetId }) => chrome.closeTab(targetId)));
		await stopWorker(chrome);
		return !(await chrome.targets()).some(isSitePage);
	};
	must("No page of the site is open", await closeSite());

	const inWorker = workerReader(chrome);
	const start = Date.now();
	await join2("/api/renown/party/join", { code: party.code });
	const shown = await waitShown(inWorker);
	const [first] = shown ?? [];
	const seconds = ((Date.now() - start) / 1000).toFixed(1);
	must(
		"A merc joins the party: the API's own message shows",
		shown?.length === 1 && first?.body === `${second.name} joined your party.`,
		first
			? `"${first.title}", "${first.body}", opens ${first.url}, ${seconds} s after the join`
			: "nothing showed"
	);
	await sleep(SLIDE_MS);
	if (phone) {
		check("Android lists the notification", androidShows(first?.body ?? "-"));
		await shade(true);
		phonePicture(join(folder, "phone-notification.png"));
		await shade(false);
	} else {
		spawnSync("scrot", [
			"--overwrite",
			join(folder, "desktop-notification.png"),
		]);
	}

	const account = await openPage(chrome, "/account");
	await account.press("Sign out");
	const left = await account.wait<string>(
		`location.pathname === "/account" ? null : location.pathname`
	);
	check("Sign out on the account page", left === "/", left ?? "still there");
	const held = await account.wait<string>(
		`navigator.serviceWorker.ready.then((one) => one.pushManager.getSubscription()).then((one) => one ? "yes" : "no")`
	);
	check("The browser let go of its subscription", held === "no");
	const still = await account.wait<string>(
		`navigator.serviceWorker.ready.then((one) => one.getNotifications()).then((all) => String(all.length))`
	);
	check("The notification on screen is gone", still === "0", `${still} left`);
	await account.picture(`${where}-signed-out.png`);
	must("No page of the site is open", await closeSite());

	await join3("/api/renown/party/join", { code: party.code });
	const after = await waitShown(inWorker);
	check(
		"Another merc joins after the sign-out: nothing shows",
		after === null,
		after ? JSON.stringify(after) : `nothing in ${ARRIVE_MS / 1000} s`
	);
	const awake = await listShown(inWorker).then(
		(all) => `the worker is awake with ${all.length} notifications`,
		() => "no message woke the site's worker"
	);
	rows.push(`       ${awake}`);
	check(
		"The bell has both joins, so the API did its part",
		(await records.joins(leader.steamId)) === 2
	);
	// Not at the sign-out itself: the API drops the browser of a session that
	// has ended when the next message comes, and sends it nothing.
	check(
		"The API forgot the browser",
		(await records.browsers(leader.userId)) === 0
	);
	if (phone) {
		check(
			"Android lists nothing",
			!androidShows(`${third.name} joined your party.`)
		);
		await shade(true);
		phonePicture(join(folder, "phone-after-sign-out.png"));
		await shade(false);
	} else {
		spawnSync("scrot", [
			"--overwrite",
			join(folder, "desktop-after-sign-out.png"),
		]);
	}
} catch (error) {
	check("The check runs to its end", false, (error as Error).message);
	if (phone) {
		try {
			phonePicture(join(folder, "failed.png"));
		} catch {
			rows.push("       the phone itself is gone");
		}
	} else {
		spawnSync("scrot", ["--overwrite", join(folder, "failed.png")]);
	}
} finally {
	writeFileSync(join(folder, "report.txt"), `${rows.join("\n")}\n`);
	await chrome.close();
	await records.close();
	stack.close();
}
process.exit(failed ? 1 : 0);
