import { matchmakingSettingsSchema } from "../../party-schemas";
import { queueJoinSchema } from "../../schemas";
import { ACTION_BODY } from "../request-schemas";
import { tagged } from "../spec-types";

// routes/queue.ts and routes/matchmaking-settings.ts.

const NO_STEAM = "The account has no Steam account linked.";
const OTHER_SITE = "The request came from another site.";

/** The refusals every queue request can get before it is read. */
const PLAYER_GATE = {
	403: `${OTHER_SITE} Or Renown is not open yet (enlistment only).`,
	409: NO_STEAM,
	503: "The queue is not available right now.",
} as const;

export const queueOperations = tagged("Queue", [
	{
		access: "public",
		description:
			"How busy each playlist is: live servers, open slots, mercs waiting and whether a server can be started. The same for every visitor, cached for five seconds.",
		errors: { 503: "The queue is not available right now." },
		method: "get",
		path: "/api/renown/lobby",
		response: { description: "Every playlist.", json: "LobbyState" },
		summary: "Lobby",
	},
	{
		access: "session",
		description:
			"The signed-in player's ticket and the lobby. Asking keeps the ticket alive and runs one matchmaking pass, so the site asks every few seconds while the player waits.",
		errors: PLAYER_GATE,
		method: "get",
		path: "/api/renown/queue",
		response: {
			description: "The lobby and the player's ticket, or a null ticket.",
			json: "QueueStatus",
		},
		summary: "Queue ticket",
	},
	{
		access: "session",
		body: queueJoinSchema,
		description:
			"Puts the player in the queue of a playlist, or moves their ticket to another one. A slot is held for them once a live server has room.",
		errors: {
			...PLAYER_GATE,
			400: "The body is not a known playlist.",
			403: `${PLAYER_GATE[403]} Or the player left too many matches and must wait.`,
			404: "No playlist has this id today.",
			409: `${NO_STEAM} Or no server runs the playlist and none can be started.`,
			415: "The body is not JSON.",
			429: "Too many queue requests. Wait a moment.",
		},
		method: "post",
		path: "/api/renown/queue",
		response: {
			description: "The lobby and the player's new ticket.",
			json: "QueueStatus",
		},
		summary: "Join the queue",
	},
	{
		access: "session",
		body: ACTION_BODY,
		description:
			"Takes the player out of the queue and frees a slot held for them.",
		errors: {
			...PLAYER_GATE,
			415: "The body is not JSON.",
			429: "Too many queue requests. Wait a moment.",
		},
		method: "post",
		path: "/api/renown/queue/leave",
		response: {
			description: "The lobby and a null ticket.",
			json: "QueueStatus",
		},
		summary: "Leave the queue",
	},
	{
		access: "session",
		description:
			"The signed-in player's matchmaking settings: their ping limit, how others may join the party they lead, and whether party invites are ignored.",
		errors: {
			409: NO_STEAM,
			503: "Matchmaking settings are not available right now.",
		},
		method: "get",
		path: "/api/renown/matchmaking-settings",
		response: {
			description: "The settings, or the defaults when none are saved.",
			json: "MatchmakingSettings",
		},
		summary: "Matchmaking settings",
	},
	{
		access: "session",
		body: matchmakingSettingsSchema,
		description:
			"Saves the matchmaking settings sent and leaves the others as they are, at most twice a second. A new ping limit also counts for a ticket already in the queue.",
		errors: {
			400: "A setting is unknown or out of range.",
			403: OTHER_SITE,
			409: NO_STEAM,
			415: "The body is not JSON.",
			429: "Settings save twice a second at most (see `Retry-After`).",
			503: "Matchmaking settings are not available right now.",
		},
		method: "put",
		path: "/api/renown/matchmaking-settings",
		response: {
			description: "The saved settings.",
			json: "MatchmakingSettings",
		},
		summary: "Save matchmaking settings",
	},
]);
