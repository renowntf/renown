import { Schema } from "effect";

/**
 * The body of every error answer: a 4xx or 503 the API chose to send, and
 * the 413 of a body over its size limit (body-limits.ts).
 */
export interface ErrorAnswer {
	/** What went wrong, as one sentence a player can read. */
	error: string;
}

/**
 * A request the API refuses. The HTTP edge turns it into a JSON answer of the
 * form `{ "error": message }` with the given status and headers, plus `code`,
 * `feature` and `action` when the refusal carries them (steam-required.ts,
 * second-step-guard.ts).
 */
export class ApiError extends Schema.TaggedError<ApiError>()("ApiError", {
	action: Schema.optional(Schema.String),
	code: Schema.optional(Schema.String),
	feature: Schema.optional(Schema.String),
	headers: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	message: Schema.String,
	status: Schema.Int,
}) {}

/** A MongoDB call that rejected or threw. */
export class DatabaseError extends Schema.TaggedError<DatabaseError>()(
	"DatabaseError",
	{
		cause: Schema.Defect(),
	}
) {}
