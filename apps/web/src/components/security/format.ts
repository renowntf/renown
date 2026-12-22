import { zoneWords } from "@/lib/time-zone/format";

import type { When } from "./types";

const WHEN: Intl.DateTimeFormatOptions = {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
	year: "numeric",
};

/** "6 Dec 2026, 07:04" in the reader's time zone. */
export function formatWhen(value: When, zone: string): string {
	return zoneWords(value, WHEN, zone, "en-GB") || String(value);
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
