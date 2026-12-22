import { env } from "@renown/env/server";

// Browser notifications are off unless WEB_PUSH_ENABLED is exactly "true" and
// the three VAPID values are usable. Off, the routes answer 404, the site
// shows no setting and nothing is sent, so a server without them behaves as
// before. Only the public key ever leaves the server.

export interface WebPushConfig {
	privateKey: string;
	publicKey: string;
	/** A mailto: or https: address the push services can reach us at. */
	subject: string;
}

export interface WebPushEnv {
	VAPID_PRIVATE_KEY?: string | undefined;
	VAPID_PUBLIC_KEY?: string | undefined;
	VAPID_SUBJECT?: string | undefined;
	WEB_PUSH_ENABLED?: string | undefined;
}

/** A P-256 key as VAPID writes it: base64url, no padding. */
const KEY = /^[A-Za-z0-9_-]+$/;
const PUBLIC_KEY_BYTES = 65;
const PRIVATE_KEY_BYTES = 32;

function isKey(value: string, bytes: number): boolean {
	return (
		KEY.test(value) && Buffer.from(value, "base64url").byteLength === bytes
	);
}

export function webPushConfig(source: WebPushEnv = env): WebPushConfig | null {
	if (source.WEB_PUSH_ENABLED?.trim() !== "true") {
		return null;
	}
	const publicKey = source.VAPID_PUBLIC_KEY?.trim() ?? "";
	const privateKey = source.VAPID_PRIVATE_KEY?.trim() ?? "";
	const subject = source.VAPID_SUBJECT?.trim() ?? "";
	return isKey(publicKey, PUBLIC_KEY_BYTES) &&
		isKey(privateKey, PRIVATE_KEY_BYTES) &&
		/^(mailto:|https:\/\/)\S+$/.test(subject)
		? { privateKey, publicKey, subject }
		: null;
}
