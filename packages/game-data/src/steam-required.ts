// Steam is the identity for every game feature. A signed-in account with no
// Steam ID (an email account) asks a Steam-only route and gets 409 with
// `{ "code": "STEAM_REQUIRED", "feature": <one of STEAM_FEATURES> }`, from
// one server helper (apps/server/src/steam-required.ts). The site reads that
// answer as the "link your Steam account" state, never as a failure, and
// never asks again (apps/web/src/lib/steam-required.ts).

/** The `code` of every Steam-required answer. */
export const STEAM_REQUIRED = "STEAM_REQUIRED";

/** The HTTP status of every Steam-required answer. */
export const STEAM_REQUIRED_STATUS = 409;

/** Every feature that lives on the Steam account, and how a page names it. */
export const STEAM_FEATURES = {
	apply: "applications",
	backpack: "your backpack",
	birthday: "birthdays",
	chat: "chat",
	creators: "creator pages",
	"daily-duty": "daily duty",
	loadout: "your TF2 loadout",
	locker: "your cosmetics",
	matchmaking: "matchmaking settings",
	party: "parties",
	picks: "perk picks",
	"private-server": "private servers",
	queue: "the queue",
	rating: "ratings",
	reroll: "contract rerolls",
	"season-pass": "pass rewards",
	surges: "surge reminders",
	track: "tracked contracts",
	trades: "trades",
	vote: "community votes",
} as const;

export type SteamFeature = keyof typeof STEAM_FEATURES;

/** The JSON body of a Steam-required answer. */
export interface SteamRequiredBody {
	code: typeof STEAM_REQUIRED;
	error: string;
	feature: SteamFeature;
}

export function isSteamFeature(value: unknown): value is SteamFeature {
	return typeof value === "string" && Object.hasOwn(STEAM_FEATURES, value);
}

/** The line a page shows for a feature an email account cannot use yet. */
export function steamRequiredLine(feature: SteamFeature): string {
	return `Link your Steam account to use ${STEAM_FEATURES[feature]}`;
}

/** The body of the answer for `feature`. */
export function steamRequiredBody(feature: SteamFeature): SteamRequiredBody {
	return {
		code: STEAM_REQUIRED,
		error: `${steamRequiredLine(feature)}.`,
		feature,
	};
}

/** The feature a Steam-required answer names, or null for any other answer. */
export function steamRequiredFeature(
	status: number,
	body: unknown
): SteamFeature | null {
	if (status !== STEAM_REQUIRED_STATUS) {
		return null;
	}
	if (typeof body !== "object" || body === null) {
		return null;
	}
	const { code, feature } = body as { code?: unknown; feature?: unknown };
	return code === STEAM_REQUIRED && isSteamFeature(feature) ? feature : null;
}
