import { createPublicKey, type KeyObject, verify } from "node:crypto";

// Discord signs every request it posts to the interactions endpoint with the
// app's Ed25519 key, over the timestamp header followed by the raw body. The
// endpoint must refuse (401) any request whose signature does not check out:
// Discord itself tests this before it accepts the endpoint, and it is the only
// thing that makes the caller's Discord id trustworthy.
// https://discord.com/developers/docs/interactions/overview#setting-up-an-endpoint

/** The DER header of an Ed25519 public key (SPKI); the 32 raw bytes follow. */
const ED25519_SPKI_HEADER = Buffer.from("302a300506032b6570032100", "hex");

const PUBLIC_KEY_HEX = /^[0-9a-f]{64}$/i;
const SIGNATURE_HEX = /^[0-9a-f]{128}$/i;
const UNIX_SECONDS = /^\d{1,12}$/;

/** How far the signed timestamp may be from the API's clock, either way. */
export const SIGNATURE_MAX_SKEW_SECONDS = 300;

/** The app's public key (64 hex characters, from the Developer Portal). */
export function discordPublicKey(hex: string): KeyObject | null {
	if (!PUBLIC_KEY_HEX.test(hex)) {
		return null;
	}
	try {
		return createPublicKey({
			format: "der",
			key: Buffer.concat([ED25519_SPKI_HEADER, Buffer.from(hex, "hex")]),
			type: "spki",
		});
	} catch {
		return null;
	}
}

export interface SignedRequest {
	/** The body exactly as received, before any parsing. */
	body: string;
	/** X-Signature-Ed25519 */
	signature: string | undefined;
	/** X-Signature-Timestamp */
	timestamp: string | undefined;
}

/** True only for a request Discord signed with this key, recently. */
export function verifyDiscordRequest(
	key: KeyObject,
	request: SignedRequest,
	nowMs: number
): boolean {
	const { body, signature, timestamp } = request;
	if (
		!(
			signature &&
			timestamp &&
			SIGNATURE_HEX.test(signature) &&
			UNIX_SECONDS.test(timestamp)
		)
	) {
		return false;
	}
	if (Math.abs(nowMs / 1000 - Number(timestamp)) > SIGNATURE_MAX_SKEW_SECONDS) {
		return false;
	}
	try {
		return verify(
			null,
			Buffer.from(timestamp + body, "utf8"),
			key,
			Buffer.from(signature, "hex")
		);
	} catch {
		return false;
	}
}
