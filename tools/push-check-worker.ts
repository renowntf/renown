// The site's service worker as the notification checks see it: whether it
// runs, what it shows, and how to stop it so that a message has to wake it.

import { sleep } from "bun";

import { type Driver, SITE, type Target } from "./push-check-chrome";
import type { Shown } from "./push-check-message";

export const WORKER = `${SITE}/sw.js`;
export const ARRIVE_MS = 30_000;
const STEP_MS = 250;
const SLEEP_TRIES = 8;

/** Looks until there is something, or null when the time is over. */
export async function poll<T>(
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

export const isWorker = (target: Target) =>
	target.type === "service_worker" && target.url === WORKER;
export const isSitePage = (target: Target) =>
	target.type === "page" && target.url.startsWith(SITE);

/** Stops the site's worker, and says whether it sleeps now. */
export async function stopWorker(chrome: Driver): Promise<boolean> {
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
	return asleep;
}

/** Runs `code` in the site's worker, which only runs once a message woke it.
 * The attached session then keeps it awake. */
export function workerReader(chrome: Driver) {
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
export type InWorker = ReturnType<typeof workerReader>;

export const listShown = (inWorker: InWorker) =>
	inWorker<Shown[]>(
		`registration.getNotifications().then((all) => all.map(({ body, data, tag, title }) => ({ body, id: data?.id ?? "", tag, title, url: data?.url ?? "" })))`
	);

/** Waits until the worker has a notification up: all of them, or null. */
export const waitShown = (inWorker: InWorker) =>
	poll(async () => {
		const all = await listShown(inWorker);
		return all.length > 0 ? all : null;
	}, ARRIVE_MS);
