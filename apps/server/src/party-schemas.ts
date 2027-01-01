import {
	PARTY_INVITE_MODES,
	PING_LIMIT_MAX,
	PING_LIMIT_MIN,
	QUEUE_ENTRY_ID_PATTERN,
	QUEUE_MAX_ENTRIES,
	receivedPing,
	SERVER_REGION_IDS,
	type ServerRegionId,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { z } from "zod";

import { PARTY_CODE_PATTERN } from "./party-rules";
import { steamId64Schema } from "./schema-fields";

// What the party routes (routes/party.ts) and the matchmaking settings
// (routes/matchmaking-settings.ts) take, and the OpenAPI document describes
// (openapi/operations/party.ts, openapi/operations/queue.ts).

const partyIdSchema = z.uuid();

/** A body that carries nothing: the request itself is the action. */
export const emptyPartyRequestSchema = z.object({}).strict();
/** The member, invited player or friend an action is about. */
export const partyMemberSchema = z
	.object({ steamId: steamId64Schema })
	.strict();
/**
 * Who to take out of the party. With `invite` only an invite is taken back:
 * a friend who accepted it in the meantime stays a member.
 */
export const partyKickSchema = z
	.object({ invite: z.boolean().optional(), steamId: steamId64Schema })
	.strict();
export const partyDeclineSchema = z.object({ partyId: partyIdSchema }).strict();
export const partyClassSchema = z
	.object({ playerClass: z.enum(TF_CLASS_IDS) })
	.strict();
export const partyJoinSchema = z.union([
	z.object({ partyId: partyIdSchema }).strict(),
	// A Steam friend's party, from the friends list (their leader's mode).
	z.object({ friend: steamId64Schema }).strict(),
	z
		.object({
			// A code typed by hand may come in lower case or with spaces.
			code: z
				.string()
				.max(32)
				.transform((value) => value.replace(/[\s-]/g, "").toUpperCase())
				.pipe(z.string().regex(PARTY_CODE_PATTERN)),
		})
		.strict(),
]);
/**
 * A playlist entry id of any playlist, for example
 * `missions:mvm_decoy_advanced.pop` (game-data party-queue-rules.ts).
 */
const entryIdSchema = z.string().regex(QUEUE_ENTRY_ID_PATTERN);
export const partySelectionSchema = z
	.object({
		entryIds: z.array(entryIdSchema).max(QUEUE_MAX_ENTRIES),
		// "Join a game in progress" (short-handed.ts). Optional: on by default.
		// Each player's own ping limit is a matchmaking setting, not a pick.
		joinInProgress: z.boolean().optional(),
		pick: z.enum(["chosen", "uncompleted"]),
	})
	.strict();
/**
 * A browser's ping to each matchmaking region: known regions only, null for
 * a region that did not answer. A number is rounded to whole ms; one out of
 * range counts as unknown (null) instead of refusing the queue start.
 */
const pingsSchema = z.partialRecord(
	z.enum(SERVER_REGION_IDS as unknown as [ServerRegionId, ...ServerRegionId[]]),
	z.number().nullable().transform(receivedPing)
);
/** The leader's answer to a friend who asked to join. */
export const partyRequestAnswerSchema = z
	.object({ accept: z.boolean(), steamId: steamId64Schema })
	.strict();
/** A mission suggested to the leader (`want`), or taken back. */
export const partyWantSchema = z
	.object({ entryId: entryIdSchema, want: z.boolean() })
	.strict();
/** The member is ready for the queue, or takes it back. */
export const partyReadySchema = z.object({ ready: z.boolean() }).strict();
export const partyPingReportSchema = z.object({ pings: pingsSchema }).strict();
// An older site sends {} to start the queue: pings are optional.
export const partyQueueStartSchema = z
	.object({ pings: pingsSchema.optional() })
	.strict();

/**
 * The matchmaking settings a player changed (game-data). A field left out
 * keeps its stored value; an older page sends them all.
 */
export const matchmakingSettingsSchema = z
	.object({
		autoQueue: z.boolean().optional(),
		ignoreInvites: z.boolean().optional(),
		inviteMode: z.enum(PARTY_INVITE_MODES).optional(),
		pingLimit: z
			.number()
			.int()
			.min(PING_LIMIT_MIN)
			.max(PING_LIMIT_MAX)
			.nullable()
			.optional(),
	})
	.strict();
