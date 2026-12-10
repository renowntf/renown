import type { When } from "./types";

const UTC_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});

/**
 * "6 Dec 2026, 07:04 UTC". Always UTC, so the server and the browser print
 * the same text and hydration never mismatches.
 */
export function formatWhen(value: When): string {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return String(value);
	}
	return `${UTC_FORMAT.format(date)} UTC`;
}

/** The base32 secret inside an otpauth:// URI, for typing in by hand. */
export function totpSecret(uri: string): string | null {
	try {
		return new URL(uri).searchParams.get("secret");
	} catch {
		return null;
	}
}

/** "ABCD EFGH IJKL": a secret in groups of four, easier to type. */
export function groupSecret(secret: string): string {
	return secret.replace(/(.{4})(?=.)/g, "$1 ");
}
