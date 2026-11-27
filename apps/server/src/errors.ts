import { Schema } from "effect";

/**
 * A request the API refuses. The HTTP edge turns it into a JSON answer of the
 * form `{ "error": message }` with the given status and headers.
 */
export class ApiError extends Schema.TaggedError<ApiError>()("ApiError", {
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
