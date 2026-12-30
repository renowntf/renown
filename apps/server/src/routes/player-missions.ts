import {
	CHAT_REASON_MAX,
	chatName,
	chatOneLine,
	DEFAULT_PROFILE,
	type OwnPlayerMissionsAnswer,
	PLAYER_MISSION_ID,
	PLAYER_MISSION_LIMITS,
	type PlayerMission,
	playerMissionMissing,
	playerMissionPopfileName,
	readPlayerMission,
	renderPlayerMissionPopfile,
	type SharedPlayerMission,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireArea } from "../admin-access";
import { type RatePlace, takeRatePlaces } from "../chat/chat-rate";
import { maskBlockedWords } from "../chat/chat-text";
import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import { clientIp } from "../lib/client-ip";
import {
	missionAddressRate,
	missionDownloadRate,
	missionSaveRate,
} from "../player-mission-rate";
import {
	deletePlayerMission,
	findOwnPlayerMission,
	ownPlayerMission,
	ownPlayerMissions,
	restorePlayerMission,
	savePlayerMission,
	sharedPlayerMission,
	sharePlayerMission,
	takeDownPlayerMission,
	unsharePlayerMission,
} from "../player-mission-store";
import { Database } from "../services/database";
import { findSteamIdForUser } from "../store";
import { requireOwnSite } from "./queue";

// The Mission workshop (renown.tf/workshop). /mission-maker is the maker's
// own: every route needs the session and answers 404 for another account's
// mission, the same as for one that never was. /player-missions is what
// everyone reads: the shared copy, and its popfile. A popfile is written here
// from the checked mission (game-data player-mission-popfile.ts); no route
// takes popfile text. Staff close a shared page with /admin/player-missions.

const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const PUBLIC = {
	"Cache-Control": "public, max-age=15, stale-while-revalidate=60",
};
const UNAVAILABLE = "The Mission workshop is not available right now";
const NOT_FOUND = "There is no such mission";
const NOT_DOWN =
	"Staff did not take this page down, or it is back already. Nothing changed.";
const CHANGED =
	"This mission was changed somewhere else. Open it again to go on.";

const idSchema = z.string().regex(PLAYER_MISSION_ID);
const revisionSchema = z.number().int().min(0).max(1_000_000_000);
const saveSchema = z
	.object({ mission: z.unknown(), revision: revisionSchema })
	.strict();
const shareSchema = z.object({ revision: revisionSchema }).strict();
const takedownSchema = z.object({ reason: z.string().max(1000) }).strict();

const missionId = (c: AppContext) =>
	decode(idSchema, c.req.param("id"), 404, NOT_FOUND);

/** Counts one request in every window, or answers 429. */
const takePlace = Effect.fnUntraced(function* (
	places: RatePlace[],
	what: string
) {
	const now = yield* Clock.currentTimeMillis;
	const place = takeRatePlaces(places, now);
	if ("waitSeconds" in place) {
		const { waitSeconds } = place;
		return yield* refuse(
			429,
			`Slow down. You can ${what} again in ${waitSeconds} s.`,
			{ ...PRIVATE, "Retry-After": String(waitSeconds) }
		);
	}
});

/** The account behind a change, counted against its rate. */
const requireMaker = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireOwnSite(c, "The workshop takes requests from Renown only");
	const session = yield* requireSession(c, PRIVATE);
	yield* takePlace(
		[
			{ key: session.user.id, window: missionSaveRate },
			{ key: clientIp(c), window: missionAddressRate },
		],
		"save"
	);
	return session;
});

const makerName = (name: string | null | undefined) =>
	maskBlockedWords(chatName(name ?? "", DEFAULT_PROFILE.displayName));

/** The mission as a .pop file to save. */
function popfileAnswer(
	c: AppContext,
	file: { id: string; mission: PlayerMission; text: string },
	headers: Record<string, string>
): Response {
	const name = playerMissionPopfileName(file.mission, file.id);
	return c.body(file.text, 200, {
		...headers,
		"Content-Disposition": `attachment; filename="${name}.pop"`,
		"Content-Type": "text/plain; charset=utf-8",
		"X-Content-Type-Options": "nosniff",
	});
}

function registerMakerRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/mission-maker",
		route(
			Effect.fn("GET /api/renown/mission-maker")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const stored = yield* database
					.run((db) => ownPlayerMissions(db, session.user.id))
					.pipe(orUnavailable(UNAVAILABLE));
				const answer: OwnPlayerMissionsAnswer = {
					missions: stored.map(ownPlayerMission),
				};
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/mission-maker/:id",
		route(
			Effect.fn("GET /api/renown/mission-maker/:id")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const id = yield* missionId(c);
				const stored = yield* database
					.run((db) => findOwnPlayerMission(db, session.user.id, id))
					.pipe(orUnavailable(UNAVAILABLE));
				return stored
					? c.json(ownPlayerMission(stored), 200, PRIVATE)
					: yield* refuse(404, NOT_FOUND, PRIVATE);
			})
		)
	);

	app.put(
		"/api/renown/mission-maker/:id",
		route(
			Effect.fn("PUT /api/renown/mission-maker/:id")(function* (c) {
				const database = yield* Database;
				const session = yield* requireMaker(c);
				const id = yield* missionId(c);
				yield* requireJson(c, "The mission must be JSON");
				const body = yield* decode(
					saveSchema,
					yield* jsonBody(c),
					400,
					"Invalid mission"
				);
				const read = readPlayerMission(body.mission);
				if ("problem" in read) {
					return yield* refuse(400, read.problem, PRIVATE);
				}
				const mission: PlayerMission = {
					...read.value,
					description: maskBlockedWords(read.value.description),
					title: maskBlockedWords(read.value.title),
				};
				const now = new Date(yield* Clock.currentTimeMillis);
				const saved = yield* database
					.run((db) =>
						savePlayerMission(
							db,
							{ id, mission, owner: session.user.id, revision: body.revision },
							now
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				switch (saved.kind) {
					case "missing":
						return yield* refuse(404, NOT_FOUND, PRIVATE);
					case "changed":
						return yield* refuse(409, CHANGED, PRIVATE);
					case "full":
						return yield* refuse(
							403,
							`You keep ${PLAYER_MISSION_LIMITS.perAccount} missions at most. Delete one to make another.`,
							PRIVATE
						);
					default:
						return c.json(ownPlayerMission(saved.stored), 200, PRIVATE);
				}
			})
		)
	);

	app.delete(
		"/api/renown/mission-maker/:id",
		route(
			Effect.fn("DELETE /api/renown/mission-maker/:id")(function* (c) {
				const database = yield* Database;
				const session = yield* requireMaker(c);
				const id = yield* missionId(c);
				yield* database
					.run((db) => deletePlayerMission(db, session.user.id, id))
					.pipe(orUnavailable(UNAVAILABLE));
				return c.json({ deleted: true }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/mission-maker/:id/share",
		route(
			Effect.fn("POST /api/renown/mission-maker/:id/share")(function* (c) {
				const database = yield* Database;
				const session = yield* requireMaker(c);
				const id = yield* missionId(c);
				yield* requireJson(c, "The share must be JSON");
				const { revision } = yield* decode(
					shareSchema,
					yield* jsonBody(c),
					400,
					"Invalid share"
				);
				const maker: SharedPlayerMission["maker"] = {
					name: makerName(session.user.name),
					steamId: (yield* findSteamIdForUser(session.user.id)) ?? null,
				};
				const now = new Date(yield* Clock.currentTimeMillis);
				const shared = yield* database
					.run((db) =>
						sharePlayerMission(
							db,
							{ id, maker, owner: session.user.id, revision },
							now
						)
					)
					.pipe(orUnavailable(UNAVAILABLE));
				switch (shared.kind) {
					case "missing":
						return yield* refuse(404, NOT_FOUND, PRIVATE);
					case "changed":
						return yield* refuse(409, CHANGED, PRIVATE);
					case "takenDown":
						return yield* refuse(
							403,
							"Staff took this mission down. It cannot be shared again.",
							PRIVATE
						);
					case "unfinished":
						return yield* refuse(422, shared.missing.join(" "), PRIVATE);
					default:
						return c.json(ownPlayerMission(shared.stored), 200, PRIVATE);
				}
			})
		)
	);

	app.delete(
		"/api/renown/mission-maker/:id/share",
		route(
			Effect.fn("DELETE /api/renown/mission-maker/:id/share")(function* (c) {
				const database = yield* Database;
				const session = yield* requireMaker(c);
				const id = yield* missionId(c);
				const stored = yield* database
					.run((db) => unsharePlayerMission(db, session.user.id, id))
					.pipe(orUnavailable(UNAVAILABLE));
				return stored
					? c.json(ownPlayerMission(stored), 200, PRIVATE)
					: yield* refuse(404, NOT_FOUND, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/mission-maker/:id/mission.pop",
		route(
			Effect.fn("GET /api/renown/mission-maker/:id/mission.pop")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const id = yield* missionId(c);
				yield* takePlace(
					[{ key: clientIp(c), window: missionDownloadRate }],
					"download"
				);
				const stored = yield* database
					.run((db) => findOwnPlayerMission(db, session.user.id, id))
					.pipe(orUnavailable(UNAVAILABLE));
				if (!stored) {
					return yield* refuse(404, NOT_FOUND, PRIVATE);
				}
				const { mission } = stored;
				const text = renderPlayerMissionPopfile(mission, {
					maker: makerName(session.user.name),
				});
				return text === null
					? yield* refuse(422, playerMissionMissing(mission).join(" "), PRIVATE)
					: popfileAnswer(c, { id, mission, text }, PRIVATE);
			})
		)
	);
}

function registerSharedRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/player-missions/:id",
		route(
			Effect.fn("GET /api/renown/player-missions/:id")(function* (c) {
				const database = yield* Database;
				const id = yield* missionId(c);
				const shared = yield* database
					.run((db) => sharedPlayerMission(db, id))
					.pipe(orUnavailable(UNAVAILABLE));
				return shared
					? c.json(shared, 200, PUBLIC)
					: yield* refuse(404, NOT_FOUND);
			})
		)
	);

	app.get(
		"/api/renown/player-missions/:id/mission.pop",
		route(
			Effect.fn("GET /api/renown/player-missions/:id/mission.pop")(
				function* (c) {
					const database = yield* Database;
					const id = yield* missionId(c);
					yield* takePlace(
						[{ key: clientIp(c), window: missionDownloadRate }],
						"download"
					);
					const shared = yield* database
						.run((db) => sharedPlayerMission(db, id))
						.pipe(orUnavailable(UNAVAILABLE));
					const text =
						shared &&
						renderPlayerMissionPopfile(shared.mission, {
							link: id,
							maker: shared.maker.name,
						});
					return shared && text
						? popfileAnswer(c, { id, mission: shared.mission, text }, PUBLIC)
						: yield* refuse(404, NOT_FOUND);
				}
			)
		)
	);
}

function registerTakedownRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/admin/player-missions/:id/takedown",
		route(
			Effect.fn("POST /api/renown/admin/player-missions/:id/takedown")(
				function* (c) {
					const database = yield* Database;
					const { id: by, name } = yield* requireArea(c, "moderation");
					const id = yield* missionId(c);
					yield* requireJson(c, "The takedown must be JSON");
					const body = yield* decode(
						takedownSchema,
						yield* jsonBody(c),
						400,
						"Invalid takedown"
					);
					const reason = chatOneLine(body.reason, CHAT_REASON_MAX);
					if (!reason) {
						return yield* refuse(400, "Say why, the maker reads it", PRIVATE);
					}
					const now = new Date(yield* Clock.currentTimeMillis);
					const done = yield* database
						.run((db) =>
							takeDownPlayerMission(
								db,
								{ by: { id: by, name }, id, reason },
								now
							)
						)
						.pipe(orUnavailable(UNAVAILABLE));
					return done
						? c.json({ takenDown: true }, 200, PRIVATE)
						: yield* refuse(404, NOT_FOUND, PRIVATE);
				}
			)
		)
	);

	app.delete(
		"/api/renown/admin/player-missions/:id/takedown",
		route(
			Effect.fn("DELETE /api/renown/admin/player-missions/:id/takedown")(
				function* (c) {
					const database = yield* Database;
					yield* requireArea(c, "moderation");
					const id = yield* missionId(c);
					const done = yield* database
						.run((db) => restorePlayerMission(db, id))
						.pipe(orUnavailable(UNAVAILABLE));
					return done
						? c.json({ takenDown: false }, 200, PRIVATE)
						: yield* refuse(404, NOT_DOWN, PRIVATE);
				}
			)
		)
	);
}

export function registerPlayerMissionRoutes(app: Hono<AppEnv>): void {
	registerMakerRoutes(app);
	registerSharedRoutes(app);
	registerTakedownRoutes(app);
}
