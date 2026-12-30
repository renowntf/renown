import type { FriendsAnswer, SteamFriend } from "@renown/game-data";
import {
	DEFAULT_MATCHMAKING_SETTINGS,
	type FriendParty,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import type { DatabaseError } from "../errors";
import { type FriendHistory, readFriendHistory } from "../friend-history";
import { friendParty } from "../party-requests";
import { readFriendIds, readSummaries } from "../steam-friends";
import { LISTED_FRIENDS, type PartyPlayer } from "./party-model";
import type { PartyKit } from "./party-reads";

const FRIEND_STATUS_ORDER = ["in_tf2", "online", "away", "offline"] as const;

/** The player's Steam friends and who of them can be invited. */
export function makeFriendsList(kit: PartyKit) {
	return (player: PartyPlayer): Effect.Effect<FriendsAnswer, DatabaseError> =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			const list = yield* Effect.promise(() =>
				readFriendIds(player.steamId, now)
			);
			if (list.problem) {
				return { friends: [], more: 0, problem: list.problem };
			}
			const accounts = yield* kit.database.run((db) =>
				db
					.collection<{ accountId?: unknown }>("account")
					.find({ accountId: { $in: [...list.ids] }, providerId: "steam" })
					.limit(5000)
					.toArray()
			);
			const onRenown = new Set(
				accounts.flatMap((account) =>
					typeof account.accountId === "string" ? [account.accountId] : []
				)
			);
			// Friends who can be invited come first: Steam names only 100
			// accounts per call.
			const shown = [
				...list.ids.filter((id) => onRenown.has(id)),
				...list.ids.filter((id) => !onRenown.has(id)),
			].slice(0, LISTED_FRIENDS);
			const summaries = yield* Effect.promise(() => readSummaries(shown, now));
			const party = yield* kit.parties((collection) =>
				collection.findOne({ memberIds: player.steamId })
			);
			// The parties friends are in, without the members who are gone, and
			// how each leader lets friends join; whether each friend takes
			// invites.
			const stored = yield* kit.parties((collection) =>
				collection
					.find({ memberIds: { $in: shown.filter((id) => onRenown.has(id)) } })
					.limit(LISTED_FRIENDS)
					.toArray()
			);
			const theirs = (yield* Effect.forEach(stored, (other) =>
				kit.standing(other, now)
			)).filter((other) => other !== null);
			const settings = yield* kit.settingsFor([
				...shown.filter((id) => onRenown.has(id)),
				...theirs.map((other) => other.leaderId),
			]);
			const partyOf = new Map<string, FriendParty>();
			for (const other of theirs) {
				const shownParty = friendParty(
					other,
					settings.get(other.leaderId)?.inviteMode ??
						DEFAULT_MATCHMAKING_SETTINGS.inviteMode,
					player.steamId,
					now
				);
				for (const id of other.memberIds) {
					partyOf.set(id, shownParty);
				}
			}
			// Level and runs together from Renown's own records. A failed read
			// leaves them out rather than showing a friend at no level.
			const history = yield* kit.database
				.run((db) => readFriendHistory(db, player.steamId, shown))
				.pipe(Effect.orElseSucceed(() => new Map<string, FriendHistory>()));
			const listed: SteamFriend[] = shown.flatMap((id) => {
				const summary = summaries.get(id);
				return summary
					? [
							{
								...summary,
								...history.get(id),
								inParty: party?.memberIds.includes(id) ?? false,
								invited: party?.inviteIds.includes(id) ?? false,
								onRenown: onRenown.has(id),
								party: partyOf.get(id) ?? null,
								takesInvites: settings.get(id)?.ignoreInvites !== true,
							},
						]
					: [];
			});
			if (listed.length === 0 && shown.length > 0) {
				return { friends: [], more: 0, problem: "unavailable" as const };
			}
			listed.sort(
				(a, b) =>
					FRIEND_STATUS_ORDER.indexOf(a.status) -
						FRIEND_STATUS_ORDER.indexOf(b.status) ||
					Number(b.onRenown) - Number(a.onRenown) ||
					a.displayName.localeCompare(b.displayName)
			);
			return {
				friends: listed,
				more: list.ids.length - listed.length,
				problem: null,
			};
		});
}
