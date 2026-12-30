// What push-check.ts sends and what it expects to see: the message, the key
// pair of one run, and the comparison with the notification that showed.
// Nothing here opens a browser or the network, so
// packages/game-data/tests/push-check.test.ts can try it.

import { createECDH, randomBytes } from "node:crypto";

/** Bytes of a P-256 private key, as the API asks (src/push/config.ts). */
const PRIVATE_KEY_BYTES = 32;

/** The fields the API sends (PushPayload in apps/server/src/push). */
export interface TestMessage {
	at: string;
	body: string;
	tag: string;
	title: string;
	url: string;
}

/** A notification as the site's worker lists it. */
export interface Shown {
	body: string;
	/** The id in the bell, which a click marks as read. */
	id: string;
	tag: string;
	title: string;
	url: string;
}

/** A ready match's message as push-send.ts makes it, in words that nobody
 * can take for a real one. The tag has the form of a bell id but is random,
 * so it belongs to no notification. */
export function testMessage(now = new Date()): TestMessage {
	return {
		at: now.toISOString(),
		body: "This is a test by the Renown team. No match was found.",
		tag: `n_${randomBytes(18).toString("base64url")}`,
		title: "Your match is ready! (test)",
		url: "/play",
	};
}

/** What is wrong with what shows: empty when it is this message, once. */
export function differences(message: TestMessage, shown: Shown[]): string[] {
	const [first] = shown;
	if (!first || shown.length > 1) {
		return [`${shown.length} notifications show, not 1`];
	}
	const wanted: Shown = {
		body: message.body,
		id: message.tag,
		tag: message.tag,
		title: message.title,
		url: message.url,
	};
	return (Object.keys(wanted) as (keyof Shown)[])
		.filter((key) => first[key] !== wanted[key])
		.map((key) => `${key} is "${first[key]}", not "${wanted[key]}"`);
}

/** A key pair for one run, in the form the API's settings have. It stays in
 * memory: never write or print it. */
export function throwawayKeys(): { privateKey: string; publicKey: string } {
	const pair = createECDH("prime256v1");
	pair.generateKeys();
	// Node drops leading zero bytes, the push library wants all 32.
	const secret = Buffer.alloc(PRIVATE_KEY_BYTES);
	const bytes = pair.getPrivateKey();
	bytes.copy(secret, PRIVATE_KEY_BYTES - bytes.length);
	return {
		privateKey: secret.toString("base64url"),
		publicKey: pair.getPublicKey().toString("base64url"),
	};
}
