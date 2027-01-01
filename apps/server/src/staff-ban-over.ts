import {
	STAFF_ALL_SERVERS,
	type StaffBanStanding,
	type StaffViewer,
	staffMay,
	staffServers,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StaffBanInput } from "./staff-bans";
import {
	BANS,
	IP_BANS,
	inForce,
	ipBanKey,
	type StoredBan,
	type StoredIpBan,
	staffBanOf,
} from "./staff-ban-store";

// What the staff page may not do unseen to a ban somebody else made: put a
// weaker one in its place, or lift another one than the page showed.

type AskedBan = Pick<StaffBanInput, "expiresAt" | "ip" | "servers" | "steamId">;

/** The ban in force that a new one takes the place of: the account's, or that
 * of an IP on its own. */
async function replacedBan(
	db: Db,
	{ ip, steamId }: AskedBan,
	now: Date
): Promise<StoredBan | StoredIpBan | null> {
	if (steamId) {
		return await staffBanOf(db, steamId, now);
	}
	const row = ip
		? await db
				.collection<StoredIpBan>(IP_BANS)
				.findOne({ _id: ipBanKey(ip, null) })
		: null;
	return row && inForce(row.expiresAt, now) ? row : null;
}

/** Whether a ban ends sooner than another, or covers fewer servers. */
function isWeaker(
	ban: Pick<AskedBan, "expiresAt" | "servers">,
	standing: Pick<AskedBan, "expiresAt" | "servers">
): boolean {
	const sooner =
		ban.expiresAt !== null &&
		(standing.expiresAt === null || standing.expiresAt > ban.expiresAt);
	const servers = staffServers(ban.servers);
	return (
		sooner ||
		!(
			servers.includes(STAFF_ALL_SERVERS) ||
			standing.servers.every((id) => servers.includes(id))
		)
	);
}

/**
 * Why a ban from the staff page is not made, or null: a longer or wider one is
 * in force, and `over` does not name it by its `at`. Making it weaker is
 * lifting a part of it, so that takes the power to unban too.
 */
export async function staffBanRefusal(
	db: Db,
	ban: AskedBan & { over?: string },
	you: StaffViewer,
	now: Date
): Promise<{
	body: { error: string; standing?: StaffBanStanding };
	status: 403 | 409;
} | null> {
	const row = await replacedBan(db, ban, now);
	if (!(row && isWeaker(ban, row))) {
		return null;
	}
	if (!staffMay(you, "unban")) {
		return {
			body: {
				error:
					"A longer or wider ban is in force already. Making it weaker takes the unban flag (e).",
			},
			status: 403,
		};
	}
	const at = row.at.toISOString();
	if (ban.over === at) {
		return null;
	}
	return {
		body: {
			error: "A longer or wider ban is in force already. Nothing was changed.",
			standing: {
				at,
				by: row.by.name,
				expiresAt: row.expiresAt?.toISOString() ?? null,
				reason: row.reason,
				servers: row.servers,
			},
		},
		status: 409,
	};
}

/** What a lift answers when `isAnotherBan`. */
export const ANOTHER_BAN =
	"Somebody made another ban after you opened this page. Nothing was lifted. Look at it first.";

/** Whether another ban stands now than the one the page showed, made `at`. */
export async function isAnotherBan(
	db: Db,
	ban: { id: string } | { steamId: string },
	at: string | undefined
): Promise<boolean> {
	if (at === undefined) {
		return false;
	}
	const row =
		"id" in ban
			? await db.collection<StoredIpBan>(IP_BANS).findOne({ id: ban.id })
			: await db.collection<StoredBan>(BANS).findOne({ _id: ban.steamId });
	return row ? row.at.toISOString() !== at : false;
}
