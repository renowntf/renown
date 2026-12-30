import { createHmac, timingSafeEqual } from "node:crypto";

// The one-click unsubscribe link of a monthly report. It names the account and
// proves with a signature that this API wrote it, so it works on any device
// and signed out. All it can do is turn the monthly report off.

export const UNSUBSCRIBE_PATH = "/api/renown/notifications/mail/unsubscribe";

const PURPOSE = "renown-monthly-report-off";

function signatureOf(secret: string, userId: string): Buffer {
	return createHmac("sha256", secret).update(`${PURPOSE}:${userId}`).digest();
}

export function unsubscribeToken(secret: string, userId: string): string {
	return `${userId}.${signatureOf(secret, userId).toString("base64url")}`;
}

/** The account a token names, or null when this API did not sign it. */
export function readUnsubscribeToken(
	secret: string,
	token: string
): string | null {
	const dot = token.lastIndexOf(".");
	if (dot < 1) {
		return null;
	}
	const userId = token.slice(0, dot);
	const given = Buffer.from(token.slice(dot + 1), "base64url");
	const expected = signatureOf(secret, userId);
	return given.byteLength === expected.byteLength &&
		timingSafeEqual(given, expected)
		? userId
		: null;
}

export function unsubscribeUrl(
	config: { apiUrl: string; secret: string },
	userId: string
): string {
	const url = new URL(UNSUBSCRIBE_PATH, config.apiUrl);
	url.searchParams.set("token", unsubscribeToken(config.secret, userId));
	return url.toString();
}

/** The headers mail apps show their own unsubscribe button for (RFC 8058). */
export function unsubscribeHeaders(url: string): Record<string, string> {
	return {
		"List-Unsubscribe": `<${url}>`,
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	};
}
