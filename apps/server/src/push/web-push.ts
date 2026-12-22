import { isRecord } from "../lib/stored-values";
import type { WebPushConfig } from "./config";

// Web Push: the browser gives the site an address on its push service and two
// keys, the API posts an encrypted message there, and the site's service
// worker (apps/web/public/sw/push.js) shows it.

export interface PushTarget {
	auth: string;
	endpoint: string;
	p256dh: string;
}

/**
 * The push services of the browsers there are. The API posts to the address
 * a browser hands it, so only these hosts are taken: any other address would
 * let a visitor make the server call it.
 */
const PUSH_HOSTS = [
	"fcm.googleapis.com",
	"android.googleapis.com",
	"push.services.mozilla.com",
	"push.apple.com",
	"notify.windows.com",
] as const;

const ENDPOINT_MAX = 1024;
const KEY = /^[A-Za-z0-9_-]+={0,2}$/;
const P256DH_LENGTH = { max: 100, min: 80 };
const AUTH_LENGTH = { max: 32, min: 16 };

function isPushHost(host: string): boolean {
	return PUSH_HOSTS.some(
		(known) => host === known || host.endsWith(`.${known}`)
	);
}

function isKey(
	value: unknown,
	length: { max: number; min: number }
): value is string {
	return (
		typeof value === "string" &&
		value.length >= length.min &&
		value.length <= length.max &&
		KEY.test(value)
	);
}

/** The address in `{ endpoint }`, or null when it is not a push service's. */
export function readEndpoint(body: unknown): string | null {
	if (
		!(isRecord(body) && typeof body.endpoint === "string") ||
		body.endpoint.length > ENDPOINT_MAX
	) {
		return null;
	}
	let url: URL;
	try {
		url = new URL(body.endpoint);
	} catch {
		return null;
	}
	return url.protocol === "https:" &&
		!(url.username || url.password || url.port) &&
		isPushHost(url.hostname)
		? url.href
		: null;
}

/** Reads PushSubscription.toJSON() as the browser sends it. */
export function readPushTarget(body: unknown): PushTarget | null {
	const endpoint = readEndpoint(body);
	if (!(endpoint && isRecord(body) && isRecord(body.keys))) {
		return null;
	}
	const { auth, p256dh } = body.keys;
	return isKey(p256dh, P256DH_LENGTH) && isKey(auth, AUTH_LENGTH)
		? { auth, endpoint, p256dh }
		: null;
}

/** What the service worker reads. */
export interface PushPayload {
	/** When the notification was made, ISO time. */
	at: string;
	body: string;
	/** The notification's id in the bell: the same event shows once. */
	tag: string;
	title: string;
	/** A path on the site. */
	url: string;
}

export interface PushDelivery {
	/** How long the push service keeps it for a browser that is off. */
	ttlSeconds: number;
	/** `high` wakes a sleeping phone at once. */
	urgency: "high" | "normal";
}

/** `gone`: the browser dropped the subscription. */
export type PushResult = "failed" | "gone" | "sent";

export type PushSender = (
	target: PushTarget,
	payload: PushPayload,
	delivery: PushDelivery,
	config: WebPushConfig
) => Promise<PushResult>;

const PUSH_TIMEOUT_MS = 10_000;

export const sendWebPush: PushSender = async (
	target,
	payload,
	delivery,
	config
) => {
	// Loaded with the first message: a server with push off never needs it.
	const { default: webpush } = await import("web-push");
	try {
		await webpush.sendNotification(
			{
				endpoint: target.endpoint,
				keys: { auth: target.auth, p256dh: target.p256dh },
			},
			JSON.stringify(payload),
			{
				timeout: PUSH_TIMEOUT_MS,
				TTL: delivery.ttlSeconds,
				urgency: delivery.urgency,
				vapidDetails: { ...config },
			}
		);
		return "sent";
	} catch (error) {
		const status =
			isRecord(error) && typeof error.statusCode === "number"
				? error.statusCode
				: null;
		if (status === 404 || status === 410) {
			return "gone";
		}
		// The status only: the address in the error is the browser's own.
		console.warn(
			`Renown could not send a browser notification (${status ?? "no answer"})`
		);
		return "failed";
	}
};
