// What a browser can do with notifications, from what it says of itself. No
// requests and no browser calls live here, so it is tested on its own.

import { isGameWindowAgent } from "../in-game";

/**
 * Where the site is open, for the setting on /account:
 * - `ready`: notifications can be turned on here;
 * - `home-screen`: an iPhone or iPad tab, where they work only in the site
 *   opened from the home screen;
 * - `unsupported`: a browser without them;
 * - `hidden`: the game's own window, which is never the place for them.
 */
export type PushPlace = "hidden" | "home-screen" | "ready" | "unsupported";

const APPLE_PHONE = /iPhone|iPad|iPod/;

export function pushPlace(device: {
	maxTouchPoints: number;
	standalone: boolean;
	supported: boolean;
	userAgent: string;
}): PushPlace {
	if (isGameWindowAgent(device.userAgent)) {
		return "hidden";
	}
	// An iPad calls itself a Mac; its touch points tell them apart.
	const apple =
		APPLE_PHONE.test(device.userAgent) ||
		(device.userAgent.includes("Macintosh") && device.maxTouchPoints > 1);
	if (apple && !device.standalone) {
		return "home-screen";
	}
	return device.supported ? "ready" : "unsupported";
}

/** The server's public key as PushManager.subscribe takes it. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
	const base64 = base64url.replaceAll("-", "+").replaceAll("_", "/");
	const raw = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
	const bytes = new Uint8Array(new ArrayBuffer(raw.length));
	for (let index = 0; index < raw.length; index += 1) {
		bytes[index] = raw.charCodeAt(index);
	}
	return bytes;
}

/** Whether a subscription was made with this key. A browser that does not
 * say which key it used is taken at its word. */
export function madeWithKey(
	used: ArrayBuffer | null,
	publicKey: string
): boolean {
	if (!used) {
		return true;
	}
	const wanted = keyBytes(publicKey);
	const held = new Uint8Array(used);
	return (
		held.length === wanted.length &&
		held.every((byte, index) => byte === wanted[index])
	);
}
