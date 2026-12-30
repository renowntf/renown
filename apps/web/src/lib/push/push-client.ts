"use client";

// Browser notifications of the signed-in merc in this browser: on, off, and
// kept in step with the API (apps/server/src/routes/push.ts). The browser
// holds one subscription for the whole site, whoever is signed in, so the
// device remembers whose it is: another merc on this device never gets the
// first one's notifications.

import { env } from "@renown/env/web";
import {
	type PushAnswer,
	type PushCategory,
	parsePushAnswer,
} from "@renown/game-data";
import { useEffect } from "react";

import { SERVICE_WORKER_OFF } from "../build-id";
import { keyBytes, madeWithKey, type PushPlace, pushPlace } from "./push-rules";
import { clearAllPushes } from "./push-shown";

const TIMEOUT_MS = 15_000;
/** Sign-out never waits longer than this for the browser to let go. */
const SIGN_OUT_MS = 3000;
/** How long a click waits for a service worker that may never start. */
const WORKER_MS = 10_000;
const OWNER_KEY = "renown:push-owner";

function supported(): boolean {
	return (
		"serviceWorker" in navigator &&
		"PushManager" in window &&
		"Notification" in window
	);
}

/** Where this page is open. Hidden too without the worker that shows them:
 * the kill switch removes it and the dev server never installs it. */
export function thisPushPlace(): PushPlace {
	if (SERVICE_WORKER_OFF || process.env.NODE_ENV !== "production") {
		return "hidden";
	}
	return pushPlace({
		maxTouchPoints: navigator.maxTouchPoints,
		standalone: window.matchMedia("(display-mode: standalone)").matches,
		supported: supported(),
		userAgent: navigator.userAgent,
	});
}

function owner(): string | null {
	try {
		return window.localStorage.getItem(OWNER_KEY);
	} catch {
		return null;
	}
}

function setOwner(userId: string | null): void {
	try {
		if (userId) {
			window.localStorage.setItem(OWNER_KEY, userId);
		} else {
			window.localStorage.removeItem(OWNER_KEY);
		}
	} catch {
		// Nowhere to keep it: the next visit starts with them off.
	}
}

function call(path: string, body?: unknown) {
	return fetch(
		new URL(
			`/api/renown/notifications/push${path}`,
			env.NEXT_PUBLIC_SERVER_URL
		),
		{
			cache: "no-store",
			credentials: "include",
			signal: AbortSignal.timeout(TIMEOUT_MS),
			...(body === undefined
				? {}
				: {
						body: JSON.stringify(body),
						headers: { "Content-Type": "application/json" },
						method: "POST",
					}),
		}
	);
}

/** A change; null when it did not go through. */
async function change(path: string, body: unknown): Promise<PushAnswer | null> {
	try {
		const response = await call(path, body);
		return response.ok ? parsePushAnswer(await response.json()) : null;
	} catch {
		return null;
	}
}

/** The switches; "off" while the server has browser notifications off. */
export async function readPush(): Promise<PushAnswer | "off" | null> {
	try {
		const response = await call("");
		if (response.status === 404) {
			return "off";
		}
		return response.ok ? parsePushAnswer(await response.json()) : null;
	} catch {
		return null;
	}
}

export async function savePushSwitch(
	category: PushCategory,
	on: boolean
): Promise<boolean> {
	return (await change("/settings", { [category]: on })) !== null;
}

async function heldSubscription(): Promise<PushSubscription | null> {
	if (!supported()) {
		return null;
	}
	const registration = await navigator.serviceWorker.getRegistration("/");
	return (await registration?.pushManager.getSubscription()) ?? null;
}

/** The site's worker once it runs. `ready` never answers in a browser that
 * would not install it, so the wait ends and the merc can try again. */
function readyWorker(): Promise<ServiceWorkerRegistration> {
	return Promise.race([
		navigator.serviceWorker.ready,
		new Promise<never>((_, refuse) => {
			setTimeout(
				() => refuse(new Error("The service worker did not start")),
				WORKER_MS
			);
		}),
	]);
}

/** This browser's subscription with the server's key, made when needed. */
async function subscribe(publicKey: string): Promise<PushSubscription> {
	const { pushManager } = await readyWorker();
	const held = await pushManager.getSubscription();
	if (held) {
		if (madeWithKey(held.options.applicationServerKey, publicKey)) {
			return held;
		}
		await held.unsubscribe();
	}
	return await pushManager.subscribe({
		applicationServerKey: keyBytes(publicKey),
		userVisibleOnly: true,
	});
}

/** The one check of a page load, and whose it was. */
let synced: { on: Promise<boolean>; userId: string } | null = null;

export type PushTurnOn = "blocked" | "dismissed" | "failed" | "on";

/**
 * Asks for permission, subscribes this browser and tells the API. Only from
 * a click: nothing else on the site ever asks.
 */
export async function turnOnPush(
	userId: string,
	publicKey: string
): Promise<PushTurnOn> {
	try {
		const permission = await Notification.requestPermission();
		if (permission !== "granted") {
			return permission === "denied" ? "blocked" : "dismissed";
		}
		const subscription = await subscribe(publicKey);
		if (!(await change("/subscribe", subscription.toJSON()))) {
			return "failed";
		}
		setOwner(userId);
		synced = { on: Promise.resolve(true), userId };
		return "on";
	} catch {
		return "failed";
	}
}

/** Unsubscribes this browser and has the API forget it. True when either
 * did: a browser that let go is dropped by the API on the next message. */
export async function turnOffPush(): Promise<boolean> {
	setOwner(null);
	synced = null;
	const held = await heldSubscription().catch(() => null);
	if (!held) {
		return true;
	}
	const [left, told] = await Promise.all([
		held.unsubscribe().catch(() => false),
		call("/unsubscribe", { endpoint: held.endpoint }).then(
			(response) => response.ok,
			() => false
		),
	]);
	return left || told;
}

/**
 * After sign-out: the API sends nothing more to a session that has ended, and
 * this browser lets go of its subscription. Never fails and never takes long.
 */
export async function dropPush(): Promise<void> {
	setOwner(null);
	synced = null;
	await Promise.race([
		Promise.all([
			clearAllPushes(),
			heldSubscription().then((held) => held?.unsubscribe()),
		]).catch(() => undefined),
		new Promise((done) => setTimeout(done, SIGN_OUT_MS)),
	]);
}

async function sync(userId: string): Promise<boolean> {
	const held = await heldSubscription();
	if (!held) {
		return false;
	}
	if (owner() !== userId) {
		// Someone else's, from before a session that ended by itself.
		await held.unsubscribe();
		setOwner(null);
		return false;
	}
	const answer = await change("/subscribe", held.toJSON());
	if (!answer) {
		throw new Error("The API did not answer");
	}
	if (madeWithKey(held.options.applicationServerKey, answer.publicKey)) {
		return true;
	}
	const renewed = await subscribe(answer.publicKey);
	return (await change("/subscribe", renewed.toJSON())) !== null;
}

/**
 * Whether this merc has notifications on in this browser. Asked once a page
 * load, it also tells the API of the session and the Steam account the
 * browser has now. Asks nothing of a browser that never turned them on. A
 * check that failed is made again the next time.
 */
export function syncPush(userId: string): Promise<boolean> {
	if (synced?.userId !== userId) {
		const check = {
			on: sync(userId).catch(() => {
				if (synced === check) {
					synced = null;
				}
				return false;
			}),
			userId,
		};
		synced = check;
		return check.on;
	}
	return synced.on;
}

/** Keeps this browser in step for the merc who is signed in. */
export function usePushSync(userId: string | null): void {
	useEffect(() => {
		if (userId && thisPushPlace() === "ready") {
			void syncPush(userId);
		}
	}, [userId]);
}
