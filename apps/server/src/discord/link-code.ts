import {
	createHash,
	createHmac,
	randomBytes,
	timingSafeEqual,
} from "node:crypto";

// The one-time code /link hands a Discord user, as `<nonce>.<signature>`:
// 16 random bytes and an HMAC over them, both base64url. The signing key is
// derived from the API's own secret under a label of its own, so the code is
// worthless anywhere else and a forged one is refused before any read. The
// store keeps only the nonce's SHA-256 (link-store.ts): a database read never
// yields a usable code. Short life and single use are the store's.

const LABEL = "renown-discord-link-v1";
const NONCE_BYTES = 16;
const SIGNATURE_BYTES = 16;
/** 16 bytes in base64url, twice, with a dot between. */
const CODE_PATTERN = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})$/;

/** How long a link page works after /link. */
export const LINK_CODE_TTL_MS = 10 * 60_000;

function signingKey(secret: string): Buffer {
	return createHmac("sha256", secret).update(LABEL).digest();
}

function signatureOf(secret: string, nonce: string): Buffer {
	return createHmac("sha256", signingKey(secret))
		.update(nonce)
		.digest()
		.subarray(0, SIGNATURE_BYTES);
}

/** The id the store keeps a code under: never the code itself. */
function storedIdOf(nonce: string): string {
	return createHash("sha256").update(`${LABEL}:${nonce}`).digest("hex");
}

/** A new code, and the id to store it under. */
export function newLinkCode(secret: string): { code: string; id: string } {
	const nonce = randomBytes(NONCE_BYTES).toString("base64url");
	const signature = signatureOf(secret, nonce).toString("base64url");
	return { code: `${nonce}.${signature}`, id: storedIdOf(nonce) };
}

/** The stored id of a code this API signed, or null for anything else. */
export function linkCodeId(secret: string, code: unknown): string | null {
	if (typeof code !== "string") {
		return null;
	}
	const parts = CODE_PATTERN.exec(code);
	const nonce = parts?.[1];
	const given = parts?.[2];
	if (!(nonce && given)) {
		return null;
	}
	const expected = signatureOf(secret, nonce);
	const actual = Buffer.from(given, "base64url");
	return actual.length === expected.length && timingSafeEqual(actual, expected)
		? storedIdOf(nonce)
		: null;
}
