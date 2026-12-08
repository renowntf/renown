import { DEFAULT_PROFILE } from "@renown/game-data";
import { Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	requireJson,
	requireSession,
	route,
} from "../http";
import { mayPlay, serversClosed } from "../play-gate";
import type { PartyPlayer } from "../services/party";
import { PostMatch } from "../services/post-match";
import { steamAvatar } from "../steam-friends";
import { requireSteamId } from "../steam-required";
import { requireOwnSite } from "./queue";

// After a run (game-data post-match.ts, docs lobby-and-queue.mdx "After a
// run"). The site reads it on the end screen and on every screen's card
// (apps/web lib/post-match/use-post-match.ts):
//
//   GET  /api/renown/post-match              PostMatchState
//   POST /api/renown/post-match/auto-queue   { on }  the setting, saved
//   POST /api/renown/post-match/cancel       {}  stops the countdown
//   POST /api/renown/post-match/queue-again  {}  queues for the run's playlist
//   POST /api/renown/post-match/ready        {}  "Continue with this lobby"
//   POST /api/renown/post-match/leave        {}  leaves the lobby group
//
// Every one: signed in with Steam, from Renown only, private. A POST takes a
// JSON body, which another site cannot make a browser send without asking
// this API first. What queues needs the servers open, as the queue does.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UNAVAILABLE = "Post-match is not available right now";

const emptySchema = z.object({}).strict();
const toggleSchema = z.object({ on: z.boolean() }).strict();

/** The signed-in merc, as the party queue knows them. */
const requirePlayer = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireOwnSite(c, "Post-match takes requests from Renown only");
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "queue", PRIVATE, {
		steam64: true,
	});
	return {
		displayName:
			(session.user.name ?? "").trim().slice(0, 64) ||
			DEFAULT_PROFILE.displayName,
		image: steamAvatar(session.user.image),
		mayQueue: mayPlay(session),
		steamId,
		userId: session.user.id,
	} satisfies PartyPlayer;
});

export function registerPostMatchRoutes(app: Hono<AppEnv>): void {
	const path = "/api/renown/post-match";

	app.get(
		path,
		route(
			Effect.fn(`GET ${path}`)(function* (c) {
				const postMatch = yield* PostMatch;
				const player = yield* requirePlayer(c);
				return c.json(
					yield* postMatch
						.view(player.steamId)
						.pipe(orUnavailable(UNAVAILABLE)),
					200,
					PRIVATE
				);
			})
		)
	);

	/** One action: a JSON body, then the state after it. */
	const action = <Schema extends z.ZodType>(
		name: string,
		schema: Schema,
		options: { queues: boolean },
		run: (
			postMatch: PostMatch["Service"],
			player: PartyPlayer,
			body: z.output<Schema>
		) => ReturnType<PostMatch["Service"]["cancel"]>
	) =>
		app.post(
			`${path}/${name}`,
			route(
				Effect.fn(`POST ${path}/${name}`)(function* (c) {
					const postMatch = yield* PostMatch;
					const player = yield* requirePlayer(c);
					yield* requireJson(c, "Post-match request must be JSON");
					const body = yield* decode(
						schema,
						yield* jsonBody(c),
						400,
						"Invalid post-match request"
					);
					// The queue waits for the servers to open (play-gate.ts).
					if (options.queues && !player.mayQueue) {
						return yield* serversClosed(PRIVATE);
					}
					return c.json(
						yield* run(postMatch, player, body).pipe(
							orUnavailable(UNAVAILABLE)
						),
						200,
						PRIVATE
					);
				})
			)
		);

	action(
		"auto-queue",
		toggleSchema,
		{ queues: false },
		(postMatch, player, body) => postMatch.setAutoQueue(player.steamId, body.on)
	);
	action("cancel", emptySchema, { queues: false }, (postMatch, player) =>
		postMatch.cancel(player.steamId)
	);
	action("queue-again", emptySchema, { queues: true }, (postMatch, player) =>
		postMatch.queueAgain(player)
	);
	action("ready", emptySchema, { queues: true }, (postMatch, player) =>
		postMatch.ready(player.steamId)
	);
	action("leave", emptySchema, { queues: false }, (postMatch, player) =>
		postMatch.leave(player.steamId)
	);
}
