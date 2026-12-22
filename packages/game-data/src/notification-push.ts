// Browser notifications: what a merc's own browsers may tell them while
// renown.tf is closed. They are the bell's notifications (notifications.ts),
// sent on by the API (apps/server/src/push), so a kind is on or off by its
// category here too. The switches are the merc's and hold for every browser
// they turned on. The API and the site keep this one copy.

import { isRecord } from "./lib/numbers";
import type { NotificationCategory } from "./notifications";

/**
 * The categories with a switch, in the order they are shown. Trades join the
 * day the trade API sends its first notification: until then the switch would
 * do nothing.
 */
export const PUSH_CATEGORIES = [
	"party",
	"items",
	"announcements",
	"community",
	"progress",
] as const satisfies readonly NotificationCategory[];

export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export type PushSettings = Record<PushCategory, boolean>;

/**
 * On when a merc turns browser notifications on: what waits for them (a match,
 * an invite, an item, a staff answer). General activity starts off.
 */
export const PUSH_DEFAULTS: Readonly<PushSettings> = {
	announcements: true,
	community: false,
	items: true,
	party: true,
	progress: false,
};

/** What GET /api/renown/notifications/push answers, and every change to it. */
export interface PushAnswer {
	/** The server's public key, for the browser's subscription. */
	publicKey: string;
	settings: PushSettings;
}

export function isPushCategory(value: unknown): value is PushCategory {
	return (PUSH_CATEGORIES as readonly unknown[]).includes(value);
}

/** The switches in a stored or sent value; a missing one is the default. */
export function pushSettingsOf(value: unknown): PushSettings {
	const given = isRecord(value) ? value : {};
	const settings: PushSettings = { ...PUSH_DEFAULTS };
	for (const category of PUSH_CATEGORIES) {
		const on = given[category];
		if (typeof on === "boolean") {
			settings[category] = on;
		}
	}
	return settings;
}

export function parsePushAnswer(value: unknown): PushAnswer | null {
	return isRecord(value) &&
		typeof value.publicKey === "string" &&
		value.publicKey !== "" &&
		isRecord(value.settings)
		? {
				publicKey: value.publicKey,
				settings: pushSettingsOf(value.settings),
			}
		: null;
}
