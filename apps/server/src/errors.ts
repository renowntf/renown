import { Schema } from "effect";

/**
 * A request the API refuses. The HTTP edge turns it into a JSON answer of the
 * form `{ "error": message }` with the given status and headers, plus `code`
 * and `feature` when the refusal carries them (see steam-required.ts).
 */
export class ApiError extends Schema.TaggedError<ApiError>()("ApiError", {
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
