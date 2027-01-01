import type {
	QueueSelection,
	RegionPingMap,
	TfClassId,
} from "@renown/game-data";
import {
	PING_REPORT_GAP_MS,
	resolveSelection,
	unfitPickRefusal,
	unfitPicks,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import {
	closePartyInvite,
	notifyPartyRemoved,
} from "../notification-producers";
import { fitSelection, sameSelection } from "../party-fit";
import { withLeader, withWant } from "../party-lead";
import { notReadyRefusal } from "../party-ready";
import { MEMBER_AWAY_MS, memberPings, withMemberPings } from "../party-rules";
import { serversClosed } from "../play-gate";
import { recordPickedClass } from "../player-class";
import { pushQueueChange } from "../queue-push";
import {
	type PartyPlayer,
	partyTuning,
	refused,
	WANT_WINDOW_MS,
} from "./party-model";
import type { PartyKit } from "./party-reads";
import { leaderOnly, queueParty } from "./party-store";

/**
 * What members do in a party once they are in: leave, remove others, hand
 * on the lead, pick missions and classes, suggest missions, report pings,
 * ready up, and start or stop the queue.
 */
export function makePartyActions(kit: PartyKit) {
	const { change, gates, queue, save } = kit;

	const create = (player: PartyPlayer) =>
		change(player, (now) => Effect.asVoid(kit.loadOrCreate(player, now)));

	/**
	 * The class the player shows as in the lineup. It is the player's own
	 * and no part of the party, so a player on their own can set it.
	 */
	const pickClass = (player: PartyPlayer, classId: TfClassId) =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			yield* kit.database.run((db) =>
				recordPickedClass(db, player.steamId, classId, new Date(now))
			);
			// The squad sees the class in its lineup.
			const party = yield* kit.parties((collection) =>
				collection.findOne({ memberIds: player.steamId })
			);
			pushQueueChange(
				(party?.memberIds ?? []).filter((id) => id !== player.steamId)
			);
			return yield* kit.status(player);
		});

	const leave = (player: PartyPlayer) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.load(player, now);
				// Out of the queue first, as their own choice: a ready match
				// they walk out on counts as declined (#790).
				yield* queue.dequeue([player.steamId], null, player.steamId);
				if (party) {
					yield* kit.withoutMember(party, player.steamId, now);
				}
			})
		);

	/**
	 * Removes a member, or takes back the invite to that player. `inviteOnly`
	 * is the press on an invite: the friend may have accepted it just before,
	 * and then stays.
	 */
	const kick = (player: PartyPlayer, steamId: string, inviteOnly: boolean) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.loadOwn(player, now);
				if (steamId === player.steamId) {
					return yield* refused(400, "Leave the party instead");
				}
				if (party.memberIds.includes(steamId)) {
					if (inviteOnly) {
						return;
					}
					yield* leaderOnly(party, player);
					yield* kit.withoutMember(party, steamId, now);
					yield* kit.tell((db) =>
						notifyPartyRemoved(
							db,
							{ by: player.displayName, partyId: party._id, steamId },
							new Date(now)
						)
					);
					return;
				}
				// Taking back an invite: the leader, or whoever sent it.
				const pending = party.invites.find(
					(entry) => entry.steamId === steamId
				);
				if (!pending) {
					return;
				}
				if (pending.invitedBy !== player.steamId) {
					yield* leaderOnly(party, player);
				}
				yield* save(kit.withoutInvite(party, steamId), now);
				kit.news.note([steamId]);
				yield* kit.tell((db) =>
					closePartyInvite(db, steamId, party._id, new Date(now))
				);
			})
		);

	const promote = (player: PartyPlayer, steamId: string) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.loadOwn(player, now);
				yield* leaderOnly(party, player);
				const member = party.members.find((entry) => entry.steamId === steamId);
				if (!member) {
					return yield* refused(404, "That player is not in the party");
				}
				yield* save(withLeader(party, member, "promoted", now), now);
			})
		);

	const select = (player: PartyPlayer, selection: QueueSelection) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.loadOrCreate(player, now);
				yield* leaderOnly(party, player);
				// A mission too small for the party is refused, never a reason
				// to leave members behind (party-size.ts).
				const [unfit] = unfitPicks(
					yield* kit.currentStates(now),
					selection,
					party.members.length
				);
				if (unfit) {
					return yield* refused(409, unfitPickRefusal(unfit));
				}
				// The same pick again (Join now once more, a second window)
				// changes nothing: the party keeps its place and its match.
				if (sameSelection(party.selection, selection)) {
					return;
				}
				// A search for the old missions stops: the leader starts the
				// queue again for the new ones. A ready match given up this
				// way is the leader's decline, as with Cancel.
				yield* queue.dequeue(party.memberIds, party._id, player.steamId);
				yield* save(
					{
						...party,
						selection: {
							entryIds: [...new Set(selection.entryIds)],
							// Short-handed backfill: missing means on.
							...(selection.joinInProgress === false
								? { joinInProgress: false }
								: {}),
							pick: selection.pick,
						},
					},
					now
				);
			})
		);

	/** Starts the queue; `pings` are the leader's latest, when sent. */
	const startQueue = (
		player: PartyPlayer,
		pings: RegionPingMap | null = null
	) =>
		change(player, (now) =>
			Effect.gen(function* () {
				if (!player.mayQueue) {
					return yield* serversClosed();
				}
				let party = yield* kit.loadOrCreate(player, now);
				yield* leaderOnly(party, player);
				// The leader's pings as of now come with the start.
				if (pings) {
					party = withMemberPings(party, player.steamId, pings, now);
					gates.pings.restart(player.steamId, now);
					yield* save(party, now);
				}
				// Everyone has to be here: a slot is held for each member.
				const away = party.members.find(
					(member) => now - member.seenAt.getTime() >= MEMBER_AWAY_MS
				);
				if (away) {
					return yield* refused(
						409,
						`${away.displayName} is away. Wait for them or remove them from the party.`
					);
				}
				const notReady = notReadyRefusal(party);
				if (notReady) {
					return yield* refused(409, notReady);
				}
				// A picked mission the party outgrew is refused by name, not
				// left out without a word.
				const states = yield* kit.currentStates(now);
				const [unfit] = unfitPicks(
					states,
					party.selection,
					party.members.length
				);
				if (unfit) {
					return yield* refused(409, unfitPickRefusal(unfit));
				}
				const entries = yield* kit.currentEntries(now);
				const cleared = yield* kit.clearedFor(party.memberIds, entries, now);
				const wanted = resolveSelection(
					party.selection,
					entries.map((entry) => entry.id),
					party.memberIds.map((id) => cleared.get(id) ?? [])
				);
				// Big Squad: only the playlists whose team fits the party today.
				const fitted = fitSelection(wanted, states, party.members.length);
				if (!fitted.ok) {
					return yield* refused(409, fitted.reason);
				}
				// The leader stands first, so the starts of servers count
				// against the player who asked.
				const leaderId = party.leaderId;
				const settings = yield* kit.settingsFor(party.memberIds);
				const members = [...party.members]
					.sort(
						(a, b) =>
							Number(b.steamId === leaderId) - Number(a.steamId === leaderId)
					)
					.map((member) => ({
						...member,
						pingLimit: settings.get(member.steamId)?.pingLimit ?? null,
						pings: memberPings(member, now),
					}));
				yield* queue.enqueue(player.steamId, members, {
					entryIds: fitted.entryIds,
					joinInProgress: party.selection.joinInProgress !== false,
					partyId: queueParty(party),
					playlistIds: fitted.playlistIds,
				});
				kit.news.note(party.memberIds);
			})
		);

	/** Pings are shared with the party only, and go with the member. */
	const notePings = (player: PartyPlayer, pings: RegionPingMap) =>
		change(player, (now) =>
			Effect.gen(function* () {
				if (!gates.pings.allow(player.steamId, now, PING_REPORT_GAP_MS, 1)) {
					return yield* refused(429, "Pings come every 10 seconds at most");
				}
				const party = yield* kit.load(player, now);
				if (party) {
					// Every 30 seconds from each member: their next poll shows it.
					yield* kit.write(
						withMemberPings(party, player.steamId, pings, now),
						now
					);
				}
				yield* queue.notePings(player.steamId, pings);
			})
		);

	/** A suggestion to the leader. It leaves the queue as it is. */
	const want = (player: PartyPlayer, entryId: string, on: boolean) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.loadOwn(player, now);
				if (on && party.members.length < 2) {
					return yield* refused(
						409,
						"Suggestions go to a party leader. Invite friends first."
					);
				}
				if (on && party.leaderId === player.steamId) {
					return yield* refused(
						409,
						"You lead the party. Pick the mission instead."
					);
				}
				if (
					!gates.wants.allow(
						player.steamId,
						now,
						WANT_WINDOW_MS,
						partyTuning.wantsPerMinute
					)
				) {
					return yield* refused(429, "Too many suggestions. Wait a moment.");
				}
				const entries = yield* kit.currentEntries(now);
				const result = withWant(
					party,
					player.steamId,
					entryId,
					on,
					entries.map((entry) => entry.id)
				);
				if (!result.ok) {
					return yield* refused(result.status, result.message);
				}
				yield* save(result.party, now);
			})
		);

	/**
	 * A member says they are ready for the queue (party-ready.ts), or takes it
	 * back. The leader always is. It changes nothing in a queue that runs.
	 */
	const ready = (player: PartyPlayer, on: boolean) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.loadOwn(player, now);
				yield* kit.noteReady(
					party._id,
					[player.steamId],
					on ? new Date(now) : null
				);
				kit.news.note(party.memberIds);
			})
		);

	/**
	 * The leader stops the queue for the whole party. Any other member leaves
	 * it alone, and the rest of the party stays in line.
	 */
	const stopQueue = (player: PartyPlayer) =>
		change(player, (now) =>
			Effect.gen(function* () {
				const party = yield* kit.load(player, now);
				kit.news.note(party?.memberIds ?? []);
				if (party && party.leaderId !== player.steamId) {
					yield* queue.dequeue([player.steamId], null, player.steamId);
					return;
				}
				yield* queue.dequeue(
					party ? party.memberIds : [player.steamId],
					party?._id ?? null,
					player.steamId
				);
			})
		);

	return {
		create,
		kick,
		leave,
		notePings,
		pickClass,
		promote,
		ready,
		select,
		startQueue,
		stopQueue,
		want,
	};
}
