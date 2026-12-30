import {
	type BossOverrides,
	bossFightAt,
	bossOverridesProblems,
	DEFAULT_TUNABLES,
	effectiveTunables,
	listBosses,
	OFFERED_TUNABLE_SECTIONS,
	PLUGIN_TUNABLE_FIELDS,
	previewBossFight,
	publicTunables,
	type RenownAdminConfig,
	smissmasOn,
	TUNABLE_GROUPS,
	tunableKeysSet,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin } from "../admin-access";
import { communityGoalBase } from "../community-goals-store";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { Auth } from "../services/auth";
import { BootstrapCache } from "../services/bootstrap-cache";
import { readRenownConfig } from "../store";
import {
	bossOverridesSchema,
	tunablesIssueMessage,
	tunablesSchema,
} from "../tunables-schema";
import {
	readStoredTunables,
	saveTunables,
	seasonInForce,
} from "../tunables-store";
import { refuseUnreadTunables } from "../tunables-unread";

// Admin tunables (game-data tunables.ts) and the boss layer
// (tunables-bosses.ts).
//
//   GET  /api/renown/tunables                  public: the values the site
//        shows numbers from, { tunables, smissmasOn, season }.
//   GET  /api/renown/admin/tunables            admin: declarations, defaults,
//        current values, what is set, the boss list, the boss layer and the
//        change history (newest first).
//   POST /api/renown/admin/tunables            admin: { tunables?,
//        bossOverrides? }, each replacing the stored one when given. 400
//        with a plain message when a value is out of range or unknown.
//   GET  /api/renown/admin/bosses/preview      admin: ?cadence=weekly|season
//        &at=ISO&bossId=&paces=0.7,1,1.25: the fight in force then (or the
//        boss given), its health over time at those paces of its planned
//        clears, beaten or escaped.
//   POST /api/renown/admin/bosses/preview      the same for a draft
//        { cadence, at?, bossId?, paces?, tunables?, bossOverrides? }.

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const PUBLIC = {
	"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
} as const;
const UNAVAILABLE = "Tunables are not available right now";

const saveSchema = z
	.object({
		bossOverrides: bossOverridesSchema.optional(),
		tunables: tunablesSchema.optional(),
	})
	.strict();

const pacesSchema = z
	.array(z.number().finite().positive().max(5))
	.min(1)
	.max(6);

const previewSchema = z
	.object({
		at: z.iso.datetime().optional(),
		bossId: z
			.string()
			.regex(/^[a-z0-9_-]{1,96}$/)
			.optional(),
		bossOverrides: bossOverridesSchema.optional(),
		cadence: z.enum(["season", "weekly"]).default("weekly"),
		paces: pacesSchema.optional(),
		tunables: tunablesSchema.optional(),
	})
	.strict();

/** The admin's id and name, for the history. */
export const adminOf = Effect.fnUntraced(function* (headers: Headers) {
	const auth = yield* Auth;
	const session = yield* auth.session(headers);
	const user = session?.user as { id?: unknown; name?: unknown } | undefined;
	return {
		id: typeof user?.id === "string" ? user.id : "unknown",
		name: typeof user?.name === "string" ? user.name : "",
	};
});

/** The first problem of a body for `schema`, in plain words. */
function bodyProblem(schema: z.ZodType, body: unknown): string | undefined {
	const parsed = schema.safeParse(body);
	if (parsed.success) {
		return undefined;
	}
	const issue = parsed.error.issues[0];
	if (!issue) {
		return undefined;
	}
	const [root] = issue.path;
	if (root === "tunables" || root === "bossOverrides") {
		return tunablesIssueMessage(issue);
	}
	return issue.code === "unrecognized_keys"
		? `Unknown field ${issue.keys.join(", ")}`
		: undefined;
}

/** The answer of GET /api/renown/admin/tunables for a config. */
function adminAnswer(
	config: RenownAdminConfig,
	history: readonly unknown[],
	now: Date
) {
	const values = effectiveTunables(config);
	return {
		bossOverrides: config.bossOverrides ?? {},
		bosses: listBosses(config.bossOverrides, communityGoalBase(config).goals),
		current: values,
		defaults: DEFAULT_TUNABLES,
		groups: TUNABLE_GROUPS,
		history: [...history].reverse(),
		overrides: config.tunables ?? {},
		pluginFields: PLUGIN_TUNABLE_FIELDS,
		season: seasonInForce(config, now),
		sections: OFFERED_TUNABLE_SECTIONS,
		set: tunableKeysSet(config.tunables),
		smissmasOn: smissmasOn(values, now),
	};
}

export function registerTunableRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/tunables",
		route(
			Effect.fn("GET /api/renown/tunables")(function* (c) {
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const values = effectiveTunables(config);
				return c.json(
					{
						season: seasonInForce(config, now),
						smissmasOn: smissmasOn(values, now),
						tunables: publicTunables(values),
					},
					200,
					PUBLIC
				);
			})
		)
	);

	app.get(
		"/api/renown/admin/tunables",
		route(
			Effect.fn("GET /api/renown/admin/tunables")(function* (c) {
				yield* requireAdmin(c);
				const config = yield* readRenownConfig;
				const stored = yield* readStoredTunables.pipe(
					orUnavailable(UNAVAILABLE)
				);
				const now = new Date(yield* Clock.currentTimeMillis);
				return c.json(adminAnswer(config, stored.history, now), 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/admin/tunables",
		route(
			Effect.fn("POST /api/renown/admin/tunables")(function* (c) {
				const cache = yield* BootstrapCache;
				yield* requireAdmin(c, "critical");
				yield* requireJson(c, "Tunables payload must be JSON");
				const body = yield* jsonBody(c);
				const problem = bodyProblem(saveSchema, body);
				if (problem) {
					return yield* refuse(400, problem);
				}
				const next = yield* decode(saveSchema, body, 400, "Invalid tunables");
				yield* refuseUnreadTunables(next.tunables);
				const config = yield* readRenownConfig;
				const merged: RenownAdminConfig = {
					...config,
					...(next.tunables === undefined ? {} : { tunables: next.tunables }),
					...(next.bossOverrides === undefined
						? {}
						: { bossOverrides: next.bossOverrides }),
				};
				if (next.bossOverrides) {
					const [bossProblem] = bossOverridesProblems(
						next.bossOverrides,
						communityGoalBase(merged).goals,
						effectiveTunables(merged)
					);
					if (bossProblem) {
						return yield* refuse(400, bossProblem);
					}
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const by = yield* adminOf(c.req.raw.headers);
				const changes = yield* saveTunables(next, by, now).pipe(
					orUnavailable("Could not persist tunables")
				);
				yield* cache.invalidate;
				const stored = yield* readStoredTunables.pipe(
					orUnavailable(UNAVAILABLE)
				);
				return c.json(
					{ changes, saved: true, ...adminAnswer(merged, stored.history, now) },
					202,
					NO_STORE
				);
			})
		)
	);

	/** The preview of one fight, for the saved layer or a draft. */
	const preview = (
		config: RenownAdminConfig,
		query: {
			at?: string;
			bossId?: string;
			cadence: "season" | "weekly";
			paces?: readonly number[];
		},
		now: Date
	) => {
		const values = effectiveTunables(config);
		const base = communityGoalBase(config);
		const goal = bossFightAt(query.cadence, query.at ?? now, {
			...(query.bossId ? { bossId: query.bossId } : {}),
			goals: base.goals,
			options: base.options,
			overrides: config.bossOverrides ?? null,
			values,
		});
		if (!goal) {
			return null;
		}
		return {
			goal,
			preview: previewBossFight(goal, {
				damagePerClear: values.communityGoals.damagePerClear,
				...(query.paces ? { paces: query.paces } : {}),
			}),
		};
	};

	app.get(
		"/api/renown/admin/bosses/preview",
		route(
			Effect.fn("GET /api/renown/admin/bosses/preview")(function* (c) {
				yield* requireAdmin(c);
				const pacesText = c.req.query("paces");
				const query = yield* decode(
					previewSchema,
					{
						...(c.req.query("at") ? { at: c.req.query("at") } : {}),
						...(c.req.query("bossId") ? { bossId: c.req.query("bossId") } : {}),
						...(c.req.query("cadence")
							? { cadence: c.req.query("cadence") }
							: {}),
						...(pacesText ? { paces: pacesText.split(",").map(Number) } : {}),
					},
					400,
					"Invalid preview request"
				);
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = preview(config, query, now);
				if (!answer) {
					return yield* refuse(404, "No such boss");
				}
				return c.json(answer, 200, NO_STORE);
			})
		)
	);

	app.post(
		"/api/renown/admin/bosses/preview",
		route(
			Effect.fn("POST /api/renown/admin/bosses/preview")(function* (c) {
				yield* requireAdmin(c);
				yield* requireJson(c, "Preview payload must be JSON");
				const body = yield* jsonBody(c);
				const problem = bodyProblem(previewSchema, body);
				if (problem) {
					return yield* refuse(400, problem);
				}
				const query = yield* decode(
					previewSchema,
					body,
					400,
					"Invalid preview request"
				);
				const config = yield* readRenownConfig;
				const draft: RenownAdminConfig = {
					...config,
					...(query.tunables === undefined ? {} : { tunables: query.tunables }),
					...(query.bossOverrides === undefined
						? {}
						: { bossOverrides: query.bossOverrides as BossOverrides }),
				};
				if (query.bossOverrides) {
					const [bossProblem] = bossOverridesProblems(
						query.bossOverrides,
						communityGoalBase(draft).goals,
						effectiveTunables(draft)
					);
					if (bossProblem) {
						return yield* refuse(400, bossProblem);
					}
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = preview(draft, query, now);
				if (!answer) {
					return yield* refuse(404, "No such boss");
				}
				return c.json(answer, 200, NO_STORE);
			})
		)
	);
}
