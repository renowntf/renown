import { createHash } from "node:crypto";

const KEY_PREFIX = "renown-email-v1";

function sha256(value: string): string {
	return createHash("sha256").update(value).digest("hex");
}

/**
 * The Idempotency-Key sent to useSend for one logical email. Callers pass a
 * stable description of the send, such as `verify:<userId>:<token hash>`;
 * useSend only ever sees its hash, so a user id, an address or a token never
 * leaves the API.
 */
export function providerIdempotencyKey(callerKey: string): string {
	return `${KEY_PREFIX}:${sha256(callerKey)}`;
}

/** SHA-256 hex of a secret (a token, a code or a link), for use in a key. */
export function hashForKey(secret: string): string {
	return sha256(secret);
}

/**
 * A caller key from its parts. `emailKey("verify", userId, hashForKey(token))`
 * gives `verify:<userId>:<hash>`. Parts must never be raw secrets.
 */
export function emailKey(kind: string, ...parts: readonly string[]): string {
	return [kind, ...parts].join(":");
}
