import { z } from "zod";

import { ERROR_ID, MATCH_ID, REQUEST_ID } from "./trace-model";

// What the site, the AOT site and the game servers may send to the trace
// routes. Every text has a cap; unknown fields are dropped.

const short = (max: number) => z.string().max(max);

export const crumbSchema = z.object({
	at: z.number(),
	text: short(300),
	type: short(20),
});

const buildSchema = z
	.object({
		commit: short(64).optional(),
		id: short(64).optional(),
		version: short(32).optional(),
	})
	.optional();

const clientSchema = z
	.object({
		lang: short(20).optional(),
		theme: short(10).optional(),
		ua: short(400).optional(),
		viewport: short(20).optional(),
	})
	.optional();

/** A browser error the site's error catcher sends (lib/trace). */
export const clientErrorSchema = z.object({
	breadcrumbs: z.array(crumbSchema).max(40).optional(),
	build: buildSchema,
	client: clientSchema,
	errorId: z.string().regex(ERROR_ID),
	kind: z.enum(["error", "render", "unhandled"]),
	message: short(2000),
	requestIds: z.array(z.string().regex(REQUEST_ID)).max(20).optional(),
	route: short(300).optional(),
	source: z.enum(["aot-site", "renown-docs", "renown-web"]),
	stack: short(16_000).optional(),
	url: short(600).optional(),
});

/** A player's report from the site's report form. */
export const siteReportSchema = z.object({
	breadcrumbs: z.array(crumbSchema).max(40).optional(),
	build: buildSchema,
	category: z.enum(["bug", "match", "reward", "account", "other"]),
	client: clientSchema,
	errorId: z.string().regex(ERROR_ID).optional(),
	/** The draft's own id: sent again, it is the same report. */
	id: z.uuid().optional(),
	/** The ticket's place and time, in the player's words; all optional. */
	map: short(80).optional(),
	matchId: z.string().regex(MATCH_ID).optional(),
	requestIds: z.array(z.string().regex(REQUEST_ID)).max(20).optional(),
	route: short(300).optional(),
	server: short(80).optional(),
	text: z.string().trim().min(3).max(2000),
	url: short(600).optional(),
	when: short(80).optional(),
});

const steamIdSchema = z.string().regex(/^76561(?:19|20)\d{10}$/);

/** One event a game server's plugin logged (renown/trace.inc). */
export const gameEventSchema = z.object({
	at: z.number().int().positive(),
	data: z.record(z.string(), z.unknown()).optional(),
	event: z.string().regex(/^[a-z_]{2,32}$/),
	level: z.enum(["error", "info", "warn"]).optional(),
	/** The map the event happened on: a batch sent at map end can already name
	 * the next one. */
	map: short(64).optional(),
	matchId: z.string().regex(MATCH_ID).optional(),
	message: short(1000).optional(),
	steamId: steamIdSchema.optional(),
});

/** A batch of events and log lines from a game server. */
export const gameTraceSchema = z.object({
	build: buildSchema,
	events: z.array(gameEventSchema).max(200).default([]),
	lines: z
		.array(
			z.object({
				file: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
				/** The map the line was read on; older plugins send none. */
				map: short(64).optional(),
				text: short(1000),
			})
		)
		.max(200)
		.default([]),
	map: short(64).optional(),
	matchId: z.string().regex(MATCH_ID).optional(),
	plugin: z.enum(["aot", "renown"]).default("renown"),
	serverId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});

/** A player's !report from in game. */
export const gameReportSchema = z.object({
	build: buildSchema,
	/** The report's own id: sent again, it is the same report. Older plugins
	 * send none. */
	id: z
		.string()
		.regex(/^[0-9a-z]{8,64}$/)
		.optional(),
	map: short(64).optional(),
	matchId: z.string().regex(MATCH_ID).optional(),
	name: short(64).optional(),
	serverId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
	steamId: steamIdSchema,
	text: z.string().trim().max(500).default(""),
	wave: z.number().int().min(0).max(999).optional(),
});
