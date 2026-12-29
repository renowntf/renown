// The monthly report by email, beside the browser notifications
// (notification-push.ts). A merc chooses it: it is off until they turn it on,
// and it only goes to an address they confirmed. The API sends it
// (apps/server/src/mail); the API and the site keep this one copy.

import { isRecord } from "./lib/numbers";

/**
 * The address of an account, as the setting needs to know it. "none" is an
 * account made with Steam that never added one.
 */
export const MAIL_ADDRESS_STATES = [
	"confirmed",
	"none",
	"unconfirmed",
] as const;

export type MailAddressState = (typeof MAIL_ADDRESS_STATES)[number];

/** What GET /api/renown/notifications/mail answers, and a change to it. */
export interface MailAnswer {
	address: MailAddressState;
	/** The monthly report is on. */
	monthly: boolean;
	/** The report is about a Steam account's runs, so one must be connected. */
	steam: boolean;
}

export function parseMailAnswer(value: unknown): MailAnswer | null {
	if (!isRecord(value)) {
		return null;
	}
	const address = MAIL_ADDRESS_STATES.find((state) => state === value.address);
	return address &&
		typeof value.monthly === "boolean" &&
		typeof value.steam === "boolean"
		? { address, monthly: value.monthly, steam: value.steam }
		: null;
}
