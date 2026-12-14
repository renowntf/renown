import { createHmac, timingSafeEqual } from "node:crypto";

// GitHub signs every webhook delivery with the hook's secret: the header
// `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 of the raw body>`. A delivery
// without it, or with any other value, is refused. The compare runs in
// constant time over equal-length buffers.

const SIGNATURE = /^sha256=([0-9a-f]{64})$/;

/** True when `signature` is GitHub's HMAC of `body` under `secret`. */
export function verifyGithubSignature(
	secret: string | undefined,
	body: string,
	signature: string | undefined
): boolean {
	if (!secret) {
		return false;
	}
	const sent = signature
		? SIGNATURE.exec(signature.trim().toLowerCase())
		: null;
	if (!sent?.[1]) {
		return false;
	}
	const expected = createHmac("sha256", secret).update(body, "utf8").digest();
	const given = Buffer.from(sent[1], "hex");
	return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The header value GitHub would send for `body` (tests and tools). */
export function githubSignature(secret: string, body: string): string {
	return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}
