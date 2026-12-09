import {
	PARTY_REQUEST_REFUSED,
	QUEUE_PICK_REFUSED,
	QUEUE_PICK_TOO_MANY,
	QUEUE_PINGS_REFUSED,
} from "@renown/game-data";
import { Effect } from "effect";
import type { z } from "zod";

import type { ApiError } from "./errors";
import { refuse } from "./http";

// The check of a party request's body (routes/party.ts). A refusal says in
// words what failed and what the player can do, and one log line names the
// route and the schema paths that failed, never the values sent.

/** One failed check of a request: where in the body, and what kind. */
export interface PartyRequestIssue {
	code: string;
	path: readonly PropertyKey[];
}

/** A failed path as the log shows it, for example `entryIds.3`. */
export function issuePath(issue: PartyRequestIssue): string {
	return issue.path.length > 0 ? issue.path.map(String).join(".") : "(body)";
}

/** What the player reads for a refused request, from its first issue. */
export function partyRequestRefusal(
	issues: readonly PartyRequestIssue[]
): string {
	const [first] = issues;
	const field = first?.path[0];
	if (field === "entryIds" && first?.code === "too_big") {
		return QUEUE_PICK_TOO_MANY;
	}
	if (field === "entryIds" || field === "entryId") {
		return QUEUE_PICK_REFUSED;
	}
	if (field === "pings") {
		return QUEUE_PINGS_REFUSED;
	}
	return PARTY_REQUEST_REFUSED;
}

/** The log line of a refused request: route and failed paths only. */
export function partyRequestLogLine(
	route: string,
	issues: readonly PartyRequestIssue[]
): string {
	const failed = issues.map((issue) => `${issuePath(issue)} (${issue.code})`);
	return `Party request refused: POST ${route}, failed ${failed.join(", ")}`;
}

/**
 * The request body checked against the route's schema, or a 400 answer in
 * words with one warning in the log.
 */
export function decodePartyRequest<Schema extends z.ZodType>(
	route: string,
	schema: Schema,
	input: unknown
): Effect.Effect<z.output<Schema>, ApiError> {
	const parsed = schema.safeParse(input);
	if (parsed.success) {
		return Effect.succeed(parsed.data);
	}
	const { issues } = parsed.error;
	return Effect.sync(() =>
		console.warn(partyRequestLogLine(route, issues))
	).pipe(Effect.andThen(refuse(400, partyRequestRefusal(issues))));
}
