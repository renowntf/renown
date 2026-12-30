// The Renown ID card: a merc's number, in the order players first signed in.
// The server gives the numbers out (apps/server/src/member-number-store.ts);
// the site and the share picture draw the card from this one answer.

export type MemberCardFinish = "gold" | "silver" | "steel";

const LAST_GOLD = 100;
const LAST_SILVER = 1000;
const NUMBER_DIGITS = 3;

/** GET /api/renown/member-card/:steamId */
export interface MemberCard {
	/** When the player first signed in, as an ISO date. */
	firstSignInAt: string;
	name: string;
	number: number;
	/** The title the merc wears on their profile card. */
	role: string;
	steamId: string;
	/** Players with a number. */
	total: number;
}

/** Gold for the first hundred, silver up to a thousand, steel after. */
export function memberCardFinish(number: number): MemberCardFinish {
	if (number <= LAST_GOLD) {
		return "gold";
	}
	return number <= LAST_SILVER ? "silver" : "steel";
}

/** `#007`, `#1234`: at least three digits. */
export function memberNumberText(number: number): string {
	return `#${String(number).padStart(NUMBER_DIGITS, "0")}`;
}

/** "No. 7 of 1,234" */
export function memberPlaceText(card: MemberCard): string {
	const total = Math.max(card.total, card.number);
	return `No. ${card.number.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;
}

/** "14 Sep 2026", the same day for every reader. */
export function memberSinceText(card: MemberCard): string {
	return new Date(card.firstSignInAt).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		timeZone: "UTC",
		year: "numeric",
	});
}

function countOf(value: unknown): number | null {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0
		? value
		: null;
}

/** Reads the API's answer; null when the player has no card. */
export function parseMemberCard(value: unknown): MemberCard | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const row = value as Record<string, unknown>;
	const number = countOf(row.number);
	const total = countOf(row.total);
	if (
		number === null ||
		total === null ||
		typeof row.firstSignInAt !== "string" ||
		Number.isNaN(Date.parse(row.firstSignInAt)) ||
		typeof row.name !== "string" ||
		typeof row.role !== "string" ||
		typeof row.steamId !== "string"
	) {
		return null;
	}
	return {
		firstSignInAt: row.firstSignInAt,
		name: row.name,
		number,
		role: row.role,
		steamId: row.steamId,
		total,
	};
}
