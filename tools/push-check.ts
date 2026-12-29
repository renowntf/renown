// Does a browser notification of renown.tf really arrive? Opens the live site
// in Google Chrome with a fresh profile, turns notifications on for a key pair
// made here, closes the tab, and sends one message with the API's own sender
// (apps/server/src/push/web-push.ts) through the browser's real push service.
// Then it reads what the site's service worker shows, clicks it, and sends the
// same message twice, which must show once.
//
//   bun tools/push-check.ts <folder>      # push-check.md and pictures go here
//
// Run by .github/workflows/push-check.yml, by hand, on Windows and Linux. It
// is signed out and its browser cannot find our API, so no merc, session or
// database takes part: the account page's button and what the API does before
// it sends are not in this check (src/push/push-send.test.ts has the latter).
// The browser's address and the keys stay in memory. Never print them.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sleep } from "bun";

import {
	type PushTarget,
	readPushTarget,
	sendWebPush,
} from "../apps/server/src/push/web-push";
import {
	type Chrome,
	type Popup,
	SITE,
	startChrome,
	type Target,
} from "./push-check-chrome";
import { type Desk, pictureNote, startDesk } from "./push-check-desktop";
import {
	differences,
	type Shown,
	type TestMessage,
	testMessage,
	throwawayKeys,
} from "./push-check-message";

const WORKER = `${SITE}/sw.js`;
/** As the API sends a ready match that is held for 45 seconds. */
const DELIVERY = { ttlSeconds: 45, urgency: "high" } as const;

const TOTAL_MS = 270_000;
const WORKER_MS = 45_000;
const SUBSCRIBE_TRIES = 4;
const SUBSCRIBE_PAUSE_MS = 3000;
const ARRIVE_MS = 30_000;
const PAGE_MS = 10_000;
const CLEAR_MS = 5000;
const SETTLE_MS = 2000;
const STEP_MS = 250;
const SLEEP_TRIES = 8;

const folder = resolve(process.argv[2] ?? "push-check");
mkdirSync(folder, { recursive: true });

interface Row {
	name: string;
	ok: boolean;
	saw: string;
}
interface Round {
	notes: string[];
	popup: Popup;
	rows: Row[];
	/** The message was taken by the push service, but nothing showed. */
	unseen: boolean;
	version: string;
}

/** A check that failed and leaves nothing for the next ones to look at. */
class Stop extends Error {}

function check(round: Round, name: string, ok: boolean, saw: string): boolean {
	round.rows.push({ name, ok, saw });
	console.log(`${ok ? "ok    " : "FAILED"} ${name}: ${saw}`);
	return ok;
}

function must(round: Round, name: string, ok: boolean, saw: string): void {
	if (!check(round, name, ok, saw)) {
		throw new Stop(name);
	}
}

/** Looks until there is something, or null when the time is over. */
async function poll<T>(
	look: () => Promise<T | null | undefined>,
	limitMs: number
): Promise<T | null> {
	for (const end = Date.now() + limitMs; Date.now() < end; ) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until it is there.
		const found = await look().catch(() => null);
		if (found) {
			return found;
		}
		await sleep(STEP_MS);
	}
	return null;
}

const isWorker = (target: Target) =>
	target.type === "service_worker" && target.url === WORKER;
const isSitePage = (target: Target) =>
	target.type === "page" && target.url.startsWith(SITE);

/** Opens the site, waits for its worker and subscribes: what the "Turn on in
 * this browser" button does, with this run's key and without our API. */
async function subscribe(
	chrome: Chrome,
	round: Round,
	publicKey: string
): Promise<PushTarget> {
	const tab = await chrome.open(SITE);
	const page = await chrome.attach(tab);
	const worker = await poll(
		() =>
			chrome.read<string | null>(
				page,
				`location.origin === "${SITE}" ? navigator.serviceWorker.ready.then(({ active }) => active?.scriptURL ?? null) : null`,
				WORKER_MS
			),
		WORKER_MS
	);
	must(
		round,
		"The live site starts its service worker",
		worker === WORKER,
		worker ?? "no worker in time"
	);

	const permission = () => chrome.read<string>(page, "Notification.permission");
	if ((await permission()) !== "granted") {
		await chrome.allow();
		round.notes.push("Notifications were allowed over the debugging socket");
	}
	const allowed = await permission();
	must(
		round,
		"Notifications are allowed for renown.tf",
		allowed === "granted",
		allowed
	);

	let target: PushTarget | null = null;
	let problem = "the subscription was not in the form the API takes";
	for (let i = 0; i < SUBSCRIBE_TRIES && !target; i += 1) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: a new profile's first tries can fail.
			const body = await chrome.read<unknown>(
				page,
				`navigator.serviceWorker.ready.then(({ pushManager }) => pushManager.subscribe({ applicationServerKey: "${publicKey}", userVisibleOnly: true })).then((held) => held.toJSON())`,
				ARRIVE_MS
			);
			target = readPushTarget(body);
		} catch (error) {
			problem = (error as Error).message.split("\n")[0] ?? problem;
			await sleep(SUBSCRIBE_PAUSE_MS);
		}
	}
	check(
		round,
		"The browser subscribes at its push service",
		target !== null,
		target ? "the API's own check takes the subscription" : problem
	);
	if (!target) {
		throw new Stop("No subscription");
	}
	await chrome.closeTab(tab);
	return target;
}

/** Stops the site's worker, so the message itself has to wake it. */
async function closeSite(chrome: Chrome, round: Round): Promise<void> {
	const blank = (await chrome.targets()).find(
		(target) => target.type === "page" && !isSitePage(target)
	);
	const session = blank ? await chrome.attach(blank.targetId) : null;
	let asleep = false;
	for (let i = 0; i < SLEEP_TRIES && session && !asleep; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: a closing tab can wake the worker again.
		await chrome.send("ServiceWorker.enable", {}, session).catch(() => ({}));
		await chrome
			.send("ServiceWorker.stopAllWorkers", {}, session)
			.catch(() => ({}));
		await sleep(STEP_MS * 2);
		asleep = !(await chrome.targets()).some(isWorker);
	}
	const open = (await chrome.targets()).filter(isSitePage).length;
	must(
		round,
		"The tab is closed, the browser runs on",
		open === 0 && blank !== undefined,
		`${open} pages of the site open, its worker is ${asleep ? "asleep" : "still awake"}`
	);
}

/** Runs `code` in the site's worker, which only runs once a message woke it.
 * The attached session then keeps it awake. */
function workerReader(chrome: Chrome) {
	let held: { session: string; targetId: string } | null = null;
	return async <T>(code: string): Promise<T> => {
		const worker = (await chrome.targets()).find(isWorker);
		if (!worker) {
			throw new Error("The site's worker is not running");
		}
		if (held?.targetId !== worker.targetId) {
			held = {
				session: await chrome.attach(worker.targetId),
				targetId: worker.targetId,
			};
		}
		return await chrome.read<T>(held.session, code);
	};
}
type InWorker = ReturnType<typeof workerReader>;

/** What the steps after the subscription share. */
interface Live {
	chrome: Chrome;
	inWorker: InWorker;
	post: (message: TestMessage) => ReturnType<typeof sendWebPush>;
	round: Round;
}

const listShown = (inWorker: InWorker) =>
	inWorker<Shown[]>(
		`registration.getNotifications().then((all) => all.map(({ body, data, tag, title }) => ({ body, id: data?.id ?? "", tag, title, url: data?.url ?? "" })))`
	);

/** Waits until the worker has a notification up: all of them, or null. */
const waitShown = (inWorker: InWorker) =>
	poll(async () => {
		const all = await listShown(inWorker);
		return all.length > 0 ? all : null;
	}, ARRIVE_MS);

/** The worker's own answer to a click, for when no real click got through. A
 * script's event may not open a window or wait, so both are stood in for;
 * gives the address the worker asked to open. */
const DISPATCH = `(async () => {
	const [notification] = await registration.getNotifications();
	if (!notification) return null;
	let asked = null;
	const waits = [];
	const event = new NotificationEvent("notificationclick", { notification });
	event.waitUntil = (work) => waits.push(work);
	self.clients.openWindow = async (url) => { asked = String(url); return null; };
	try {
		self.dispatchEvent(event);
		await Promise.all(waits);
	} finally {
		delete self.clients.openWindow;
	}
	return asked;
})()`;

/** Clicks the notification and looks at the page that opens. */
async function clickIt(
	{ chrome, inWorker, post, round }: Live,
	desk: Desk,
	message: TestMessage
): Promise<void> {
	const wanted = `${SITE}${message.url}`;
	const opened = () =>
		poll(
			async () =>
				(await chrome.targets()).find(
					(target) =>
						target.type === "page" && target.url.split(/[?#]/)[0] === wanted
				),
			PAGE_MS
		);
	const { clicked, launchId, notes } = await desk.click();
	round.notes.push(...notes);
	let how = "a real mouse click";
	if (launchId) {
		// Windows hands a click to the merc's usual Chrome, never to one with a
		// temporary profile: pass it on the way Chrome itself does.
		chrome.handClick(launchId);
		how =
			"a real mouse click on the Windows notification, handed on by this check to its temporary profile";
	}
	let page = clicked ? await opened() : null;
	if (!page) {
		how =
			"NOT a real click: that opened nothing, so the click event was dispatched in the worker and this check opened the address it asked for";
		// The mouse may have taken it off the screen: then a new one is needed.
		if ((await listShown(inWorker).catch(() => [])).length === 0) {
			await post(testMessage());
			await waitShown(inWorker);
		}
		const asked = await inWorker<string | null>(DISPATCH).catch(() => null);
		if (asked) {
			await chrome.open(asked);
			page = await opened();
		}
	}
	check(
		round,
		`A click opens ${wanted}`,
		page !== null,
		page ? how : "the page did not open"
	);
	const cleared = await poll(
		async () => (await listShown(inWorker)).length === 0,
		CLEAR_MS
	);
	check(
		round,
		"The click takes the notification away",
		cleared === true,
		cleared ? "none left" : "it still shows"
	);
	if (page) {
		try {
			const session = await chrome.attach(page.targetId);
			await sleep(SETTLE_MS);
			const { data } = await chrome.send(
				"Page.captureScreenshot",
				{ format: "png" },
				session
			);
			writeFileSync(
				join(folder, `opened-page-${round.popup}.png`),
				Buffer.from(String(data), "base64")
			);
		} catch {
			round.notes.push("No picture of the opened page could be taken");
		}
	}
	// Left open and in front, the site would show its own card instead.
	const left = (await chrome.targets()).filter(isSitePage);
	await Promise.all(left.map(({ targetId }) => chrome.closeTab(targetId)));
}

async function walk(chrome: Chrome, round: Round): Promise<void> {
	const keys = throwawayKeys();
	const target = await subscribe(chrome, round, keys.publicKey);
	await closeSite(chrome, round);
	const inWorker = workerReader(chrome);
	const post = (message: TestMessage) =>
		sendWebPush(target, message, DELIVERY, { ...keys, subject: SITE });

	const first = testMessage();
	const picture = join(folder, `notification-${round.popup}.png`);
	const desk = await startDesk(first.title, picture, round.popup);
	try {
		const start = Date.now();
		const answer = await post(first);
		must(
			round,
			"The push service takes the message",
			answer === "sent",
			answer
		);
		const shown = await waitShown(inWorker);
		const seconds = ((Date.now() - start) / 1000).toFixed(1);
		round.unseen = shown === null;
		const wrong = differences(first, shown ?? []);
		must(
			round,
			"It shows with the right title, text, link and tag",
			wrong.length === 0,
			wrong.join("; ") ||
				`"${first.title}", "${first.body}", ${first.url}, tag as sent, ${seconds} s after sending`
		);
		await clickIt({ chrome, inWorker, post, round }, desk, first);
		round.notes.push(pictureNote(picture));
	} finally {
		desk.close();
	}

	const again = testMessage();
	await inWorker(
		`self.checkPushes = 0; self.addEventListener("push", () => { self.checkPushes += 1; })`
	);
	const answers = [await post(again), await post(again)];
	const arrived = () => inWorker<number>("self.checkPushes");
	await poll(async () => (await arrived()) >= answers.length, ARRIVE_MS);
	// The worker takes a moment to show the second one.
	await sleep(SETTLE_MS);
	const count = await arrived();
	const twice = differences(again, await listShown(inWorker));
	check(
		round,
		"The same message sent twice shows once",
		count === answers.length && twice.length === 0,
		`${count} of ${answers.length} arrived (${answers.join(", ")}), ${twice.join("; ") || "1 notification shows"}`
	);
	await inWorker(
		"registration.pushManager.getSubscription().then((held) => held?.unsubscribe())"
	).catch(() => undefined);
}

async function runRound(popup: Popup): Promise<Round> {
	const round: Round = {
		notes: [],
		popup,
		rows: [],
		unseen: false,
		version: "",
	};
	const chrome = await startChrome(popup);
	round.version = chrome.version;
	console.log(`${chrome.version}, notifications drawn by ${drawnBy(popup)}`);
	try {
		await walk(chrome, round);
	} catch (error) {
		if (!(error instanceof Stop)) {
			check(round, "The check runs to its end", false, (error as Error).message);
		}
	} finally {
		await chrome.close();
	}
	return round;
}

function drawnBy(popup: Popup): string {
	return popup === "system" ? "Windows" : "Chrome itself";
}

const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

function report({ notes, popup, rows, version }: Round): string {
	return [
		`### ${process.platform === "win32" ? "Windows" : "Linux"}, ${version}, notifications drawn by ${drawnBy(popup)}`,
		"",
		"| Check | Result | Seen |",
		"| --- | --- | --- |",
		...rows.map(
			({ name, ok, saw }) =>
				`| ${cell(name)} | ${ok ? "ok" : "**failed**"} | ${cell(saw)} |`
		),
		"",
		...notes.map((note) => `- ${note}`),
		"",
	].join("\n");
}

async function main(): Promise<boolean> {
	const rounds = [
		await runRound(process.platform === "win32" ? "system" : "chrome"),
	];
	// A runner's Windows may refuse to show notifications at all. Chrome's own
	// popups then still prove the message, the worker and the click.
	if (rounds[0]?.popup === "system" && rounds[0].unseen) {
		rounds[0].notes.push(
			"Windows showed nothing, so the check ran again with Chrome's own popups"
		);
		rounds.push(await runRound("chrome"));
	}
	const text = rounds.map(report).join("\n");
	writeFileSync(join(folder, "push-check.md"), text);
	if (process.env.GITHUB_STEP_SUMMARY) {
		appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
	}
	return rounds.at(-1)?.rows.every(({ ok }) => ok) ?? false;
}

setTimeout(() => {
	console.error("The check took too long");
	process.exit(1);
}, TOTAL_MS).unref();

main().then(
	(passed) => process.exit(passed ? 0 : 1),
	(error: Error) => {
		console.error(error.message);
		process.exit(1);
	}
);
