import type { z } from "zod";

import type { ResponseSchemaName } from "./response-schemas";
import type { TagName } from "./tags";

// How an operation of the published API is described. Each tag's file in
// ./operations lists its routes with these; ./document.ts turns them into
// OpenAPI. Requests reuse the zod schemas the handlers decode with; answers
// name a TypeScript type that ./types re-exports for the JSON Schema
// generator (./response-schemas.ts).

export type HttpMethod = "delete" | "get" | "patch" | "post" | "put";

/**
 * Who may call an operation.
 * - `public`: anyone; the session is not read.
 * - `session`: a signed-in Steam session, or 401.
 * - `optional-session`: anyone; a signed-in caller gets their own view.
 */
export type Access = "optional-session" | "public" | "session";

/** An error status an operation can answer, with when it happens. */
export type ErrorAnswers = Readonly<Partial<Record<ErrorStatus, string>>>;

export type ErrorStatus =
	| 400
	| 401
	| 402
	| 403
	| 404
	| 409
	| 410
	| 415
	| 422
	| 423
	| 429
	| 502
	| 503;

/** The success answer of an operation. */
export type SuccessAnswer =
	| {
			readonly description: string;
			/** The answer's JSON, a type of ./types. */
			readonly json: ResponseSchemaName;
			/** 200 unless set. */
			readonly status?: 200 | 201 | 202;
	  }
	| {
			readonly description: string;
			/** A `text/plain` answer. */
			readonly text: true;
	  }
	| {
			readonly description: string;
			/** A redirect: the `Location` header names where to go. */
			readonly redirect: 302;
	  }
	| {
			readonly description: string;
			/** No body: 204. */
			readonly empty: 204;
	  }
	| {
			readonly description: string;
			/** A `text/csv` download. */
			readonly csv: true;
	  }
	| {
			readonly description: string;
			/**
			 * A `text/event-stream` (Server-Sent Events): each message's data is
			 * JSON of this type of ./types.
			 */
			readonly stream: ResponseSchemaName;
	  };

/** One route of the published API. */
export interface OperationSpec {
	readonly access: Access;
	/** The request body, as the handler decodes it (JSON). */
	readonly body?: z.ZodType;
	/** One or two sentences: what it does and what it answers. */
	readonly description: string;
	readonly errors?: ErrorAnswers;
	readonly method: HttpMethod;
	/** Path parameters, keyed as in the path (`:steamId`). */
	readonly params?: z.ZodObject;
	/** The path as Hono registers it, with `:name` parameters. */
	readonly path: string;
	readonly query?: z.ZodObject;
	readonly response: SuccessAnswer;
	/** A few words for the sidebar. */
	readonly summary: string;
	readonly tag: TagName;
}

/** An operation of a tag's file: the tag is set once for all of them. */
export type TaggedOperation = Omit<OperationSpec, "tag">;

/** Puts one tag on each of a file's operations. */
export function tagged(
	tag: TagName,
	operations: readonly TaggedOperation[]
): OperationSpec[] {
	return operations.map((operation) => ({ ...operation, tag }));
}

/** A route left out of the published document, and why. */
export interface ExcludedRoute {
	readonly method: HttpMethod;
	readonly path: string;
	readonly reason: ExclusionReason;
}

export type ExclusionReason =
	| "admin"
	| "auth-handler"
	| "game-server"
	| "internal"
	| "webhook";
