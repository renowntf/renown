import { z } from "zod";

import {
	emptyPartyRequestSchema,
	partyClassSchema,
	partyDeclineSchema,
	partyJoinSchema,
	partyKickSchema,
	partyMemberSchema,
	partyPingReportSchema,
	partyQueueStartSchema,
	partyReadySchema,
	partyRequestAnswerSchema,
	partySelectionSchema,
	partyWantSchema,
} from "../../party-schemas";
import type { ErrorAnswers, TaggedOperation } from "../spec-types";
import { tagged } from "../spec-types";

// routes/party.ts: every party route answers the player's party status, so
// the site redraws from one shape.

const NO_STEAM = "The account has no Steam account linked.";
const UNAVAILABLE = "Parties are not available right now.";
const LEADER_ONLY = "Only the party leader can do that.";
const NOT_IN_PARTY = "The player is not in a party.";

/** What every party request can get before its body is read. */
const PLAYER_GATE: ErrorAnswers = {
	403: "The request came from another site.",
	409: NO_STEAM,
	503: UNAVAILABLE,
};

/** What every party change can get: the gate and a bad body. */
const CHANGE_GATE: ErrorAnswers = {
	...PLAYER_GATE,
	400: "The body does not match the request schema.",
	415: "The body is not JSON.",
};

/** `?idle=1` on GET /api/renown/party (read by hand in the route). */
const partyStatusQuery = z.object({
	idle: z
		.enum(["1"])
		.optional()
		.describe(
			"1 when nobody used the site for a while: a leader who stays idle hands the lead on."
		),
});

/** A POST to /api/renown/party/{action} that answers the party status. */
function change(
	action: string,
	summary: string,
	description: string,
	body: TaggedOperation["body"],
	errors: ErrorAnswers = {}
): TaggedOperation {
	return {
		access: "session",
		body,
		description,
		errors: { ...CHANGE_GATE, ...errors },
		method: "post",
		path: `/api/renown/party/${action}`,
		response: {
			description: "The player's party status after the change.",
			json: "PartyStatus",
		},
		summary,
	};
}

export const partyOperations = tagged("Party", [
	{
		access: "session",
		description:
			"The player's party, the invites waiting for them and the party's queue. Asking keeps the player's place in the party and the queue alive, so the site asks every few seconds.",
		errors: PLAYER_GATE,
		method: "get",
		path: "/api/renown/party",
		query: partyStatusQuery,
		response: { description: "The party status.", json: "PartyStatus" },
		summary: "Party status",
	},
	{
		access: "session",
		description:
			"The player's Steam friends and which of them can be invited. Steam is asked for the signed-in player only.",
		errors: {
			...PLAYER_GATE,
			503: "Steam friends are not available right now.",
		},
		method: "get",
		path: "/api/renown/friends",
		response: {
			description: "The friends, or the reason Steam gave none.",
			json: "FriendsAnswer",
		},
		summary: "Steam friends",
	},
	change(
		"create",
		"Create a party",
		"Starts a party led by the player, or keeps the one they are in.",
		emptyPartyRequestSchema
	),
	change(
		"invite",
		"Invite a friend",
		"Invites a Steam friend who has a Renown account to the player's party, making the party first when needed.",
		partyMemberSchema,
		{
			400: "The body is invalid, or it names the player.",
			403: "The request came from another site, the player does not lead the party, or the player is not a Steam friend.",
			404: "That friend has no Renown account yet.",
			409: "The party is full, too many invites are out, or the Steam friends list is private or unavailable.",
			429: "Too many invites. Wait a moment.",
		}
	),
	change(
		"join",
		"Join a party",
		"Joins a party by invite (`partyId`), by its code (`code`), or asks to join a Steam friend's party (`friend`) as that leader's invite mode allows.",
		partyJoinSchema,
		{
			403: "The request came from another site, or the friend's party takes no requests from the player.",
			404: "No party has this code, the invite is no longer open, or the friend is not in a party.",
			409: "The party is full, or too many requests are waiting.",
			429: "Too many tries. Wait a moment.",
		}
	),
	change(
		"decline",
		"Decline an invite",
		"Turns down an invite to another party. An invite that is gone already changes nothing.",
		partyDeclineSchema
	),
	change(
		"request",
		"Answer a join request",
		"The leader lets a friend who asked to join in (`accept: true`), or turns them away.",
		partyRequestAnswerSchema,
		{
			403: `The request came from another site. Or ${LEADER_ONLY.toLowerCase()}`,
			404: `${NOT_IN_PARTY} Or that request is no longer open.`,
		}
	),
	change(
		"leave",
		"Leave the party",
		"Takes the player out of their party and out of the queue. The rest of the party stays in line. The lead passes on when the leader leaves.",
		emptyPartyRequestSchema
	),
	change(
		"kick",
		"Remove a member",
		"The leader removes a member, or takes back an invite to that player. With `invite: true` only an invite is taken back: a player who accepted it in the meantime stays.",
		partyKickSchema,
		{
			400: "The body is invalid, or it names the leader (leave instead).",
			403: `The request came from another site. Or ${LEADER_ONLY.toLowerCase()}`,
			404: NOT_IN_PARTY,
		}
	),
	change(
		"promote",
		"Hand on the lead",
		"The leader makes another member the leader.",
		partyMemberSchema,
		{
			403: `The request came from another site. Or ${LEADER_ONLY.toLowerCase()}`,
			404: `${NOT_IN_PARTY} Or that player is not in the party.`,
		}
	),
	change(
		"want",
		"Suggest a mission",
		"A member suggests a mission of today's rotation to the leader (`want: true`), or takes the suggestion back.",
		partyWantSchema,
		{
			404: `${NOT_IN_PARTY} Or that mission is not in rotation now.`,
			409: "The player leads the party or is on their own, or already suggests the most missions at a time.",
			429: "Too many suggestions. Wait a moment.",
		}
	),
	change(
		"selection",
		"Pick the missions",
		"The leader picks the missions the party queues for: chosen entries, or every one not cleared yet. A change stops a running search; the same pick again keeps the place in line.",
		partySelectionSchema,
		{
			403: `The request came from another site. Or ${LEADER_ONLY.toLowerCase()}`,
		}
	),
	change(
		"class",
		"Pick a class",
		"Sets the class the player shows as in the squad lineup. A player on their own sets it too.",
		partyClassSchema
	),
	change(
		"ready",
		"Ready up",
		"The player says they are ready for the party to queue (`ready: true`), or takes it back. The leader always counts as ready. It lasts until the party's match is found, or the player leaves the queue or the party.",
		partyReadySchema,
		{ 404: NOT_IN_PARTY }
	),
	change(
		"queue",
		"Queue the party",
		"The leader puts the whole party in the queue for the picked missions, with their latest pings when sent.",
		partyQueueStartSchema,
		{
			403: `The request came from another site, Renown is not open yet, or ${LEADER_ONLY.toLowerCase()}`,
			409: `${NO_STEAM} Or a member is away or not ready, or no picked mission fits the party today.`,
		}
	),
	change(
		"ping",
		"Report pings",
		"The player's ping to each matchmaking region, sent every 30 seconds while the site is open on a party or the queue. Shared with the party only.",
		partyPingReportSchema,
		{ 429: "Pings come every 10 seconds at most." }
	),
	change(
		"queue/leave",
		"Leave the queue",
		"The leader takes the whole party out of the queue. Any other member leaves the queue alone, and the rest of the party stays in line.",
		emptyPartyRequestSchema
	),
]);
