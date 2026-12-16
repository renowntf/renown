import { eventTopicAccess } from "@renown/game-data";
import type { Db } from "mongodb";

// Who may follow which topic (game-data events.ts lists them). Public topics
// are open to anyone. `queue:me` and `notifications:me` become the signed-in
// merc's own topic (`queue:<steamId>`). A member topic needs a check that
// the merc belongs: a feature registers one with `registerMemberCheck`.

export type MemberCheck = (
	db: Db,
	id: string,
	steamId: string
) => Promise<boolean>;

const memberChecks = new Map<string, MemberCheck>();

/**
 * Families whose failed check only leaves the topic out instead of refusing
 * the whole stream: `live:<serverId>` (routes/live.ts) is asked by a board
 * whose match may have just ended, and the same stream carries the chat.
 * `party:<partyId>` carries the party chat (routes/party-chat.ts) on that
 * same stream, and a merc who just left the party may still ask for it.
 */
const quietFamilies = new Set<string>(["live", "party"]);

/** Lets members of a `family:<id>` topic follow it. */
export function registerMemberCheck(family: string, check: MemberCheck): void {
	memberChecks.set(family, check);
}

// A party's members follow `party:<partyId>` (services/party.ts stores them).
registerMemberCheck("party", async (db, partyId, steamId) => {
	const party = await db
		.collection<{ _id: string; members?: { steamId?: unknown }[] }>(
			"renown_parties"
		)
		.findOne({ _id: partyId });
	return party?.members?.some((member) => member.steamId === steamId) === true;
});

export type TopicRefusal = { error: string; status: 401 | 403 };

/**
 * The internal topic of each asked one (`queue:me` to `queue:<steamId>`),
 * or why the stream may not follow it. `steamId` is the signed-in merc's.
 */
export async function resolveTopics(
	db: Db,
	topics: readonly string[],
	steamId: string | undefined
): Promise<Map<string, string> | TopicRefusal> {
	const internal = new Map<string, string>();
	for (const topic of topics) {
		const access = eventTopicAccess(topic);
		if (access === "public") {
			internal.set(topic, topic);
			continue;
		}
		const [family = "", id = ""] = topic.split(":");
		if (!steamId) {
			if (quietFamilies.has(family)) {
				continue;
			}
			return { error: `Sign in with Steam to follow ${topic}`, status: 401 };
		}
		if (access === "self") {
			internal.set(`${family}:${steamId}`, topic);
			continue;
		}
		const check = memberChecks.get(family);
		if (!(check && (await check(db, id, steamId)))) {
			if (quietFamilies.has(family)) {
				continue;
			}
			return { error: `Not a member of ${topic}`, status: 403 };
		}
		internal.set(topic, topic);
	}
	return internal;
}
