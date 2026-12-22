import {
	isKnownCampaign,
	promoFor,
	effectiveTunables,
	resolveSeason,
	type SeasonConfig,
	type SeasonSchedule,
	seasonScheduleWith,
	seasonTentpoles,
	type Tentpole,
	TENTPOLES,
	upcomingSeasons,
	XPROMO_SURFACES,
	type XpromoSurface,
	xpromoUrl,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db } from "mongodb";
import { z } from "zod";

import { requireAdmin } from "../admin-access";
import {
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	route,
} from "../http";
import { clientIp } from "../lib/client-ip";
import { Database } from "../services/database";
import { readRenownConfig } from "../store";

// Renown x Alchemy cross-promotion. The calendar lives in
// packages/game-data/src/tentpoles.ts. These routes serve it (with the
// season starts built from the live season config), resolve what one surface
// shows now, and count clicks: one counter per UTC day, surface and campaign.
// Nothing about the visitor is stored. The per-IP rate limit below is kept in
// memory only.

export const XPROMO_CLICKS = "renown_xpromo_clicks";

export interface StoredXpromoClick {
	campaign: string;
	count: number;
	/** UTC, YYYY-MM-DD. */
	day: string;
	surface: XpromoSurface;
}

const PUBLIC = { "Cache-Control": "public, max-age=300" };
const PRIVATE = { "Cache-Control": "private, no-store" };

const DAY_MS = 86_400_000;
/** Upcoming seasons listed after the current one. */
const UPCOMING_SEASONS = 2;
/** Clicks one IP may report per window. */
const CLICK_LIMIT = 30;
const CLICK_WINDOW_MS = 60_000;
/** The limiter forgets everyone once it holds this many IPs. */
const CLICK_MEMORY = 10_000;
const ADMIN_DAYS_DEFAULT = 30;
const ADMIN_DAYS_MAX = 366;
const ADMIN_ROW_LIMIT = 50_000;

function isoDay(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

function isSurface(value: unknown): value is XpromoSurface {
	return (
		typeof value === "string" &&
		(XPROMO_SURFACES as readonly string[]).includes(value)
	);
}

/**
 * The fixed tentpoles plus season starts: the current season while its first
 * week is still on (or ahead), then the next two. Only automated mode has
 * upcoming seasons; manual mode gives just the current one.
 */
export function tentpolesFor(
	season: SeasonConfig,
	now: Date,
	/** Admin's season schedule (tunables). */
	schedule: SeasonSchedule = {}
): Tentpole[] {
	const today = isoDay(now.getTime());
	const seasons = [
		resolveSeason(season, now, schedule),
		...upcomingSeasons(season, now, UPCOMING_SEASONS, schedule),
	];
	const starts = seasonTentpoles(seasons).filter(
		(tentpole) => tentpole.end === null || tentpole.end >= today
	);
	return [...TENTPOLES, ...starts];
}

const clicksByIp = new Map<string, number[]>();

/** True when this IP may report another click now. Memory only. */
function allowClick(ip: string, now: number): boolean {
	const recent = (clicksByIp.get(ip) ?? []).filter(
		(at) => now - at < CLICK_WINDOW_MS
	);
	if (recent.length >= CLICK_LIMIT) {
		return false;
	}
	if (clicksByIp.size >= CLICK_MEMORY) {
		clicksByIp.clear();
	}
	clicksByIp.set(ip, [...recent, now]);
	return true;
}

const clickSchema = z.object({
	campaign: z.string().max(64),
	surface: z.string().max(64),
});

const daysSchema = z.coerce
	.number()
	.int()
	.min(1)
	.max(ADMIN_DAYS_MAX)
	.default(ADMIN_DAYS_DEFAULT);

/** Adds one click, retrying once if a parallel upsert made the doc first. */
async function countClick(
	db: Db,
	key: Omit<StoredXpromoClick, "count">
): Promise<void> {
	const collection = db.collection<StoredXpromoClick>(XPROMO_CLICKS);
	const bump = () =>
		collection.updateOne(key, { $inc: { count: 1 } }, { upsert: true });
	try {
		await bump();
	} catch (error) {
		if ((error as { code?: unknown } | null)?.code !== 11_000) {
			throw error;
		}
		await bump();
	}
}

interface ClickRow {
	campaign: string;
	clicks: number;
	surface: string;
}

async function readClickSummary(db: Db, days: number, now: number) {
	const to = isoDay(now);
	const from = isoDay(now - (days - 1) * DAY_MS);
	const rows = await db
		.collection<StoredXpromoClick>(XPROMO_CLICKS)
		.find({ day: { $gte: from } })
		.limit(ADMIN_ROW_LIMIT)
		.toArray();
	const totals = new Map<string, ClickRow>();
	const byDay = new Map<string, { clicks: number; rows: ClickRow[] }>();
	let total = 0;
	for (const row of rows) {
		const count = typeof row.count === "number" ? row.count : 0;
		total += count;
		const key = `${row.surface}\u0000${row.campaign}`;
		const sum = totals.get(key) ?? {
			campaign: row.campaign,
			clicks: 0,
			surface: row.surface,
		};
		sum.clicks += count;
		totals.set(key, sum);
		const day = byDay.get(row.day) ?? { clicks: 0, rows: [] };
		day.clicks += count;
		day.rows.push({
			campaign: row.campaign,
			clicks: count,
			surface: row.surface,
		});
		byDay.set(row.day, day);
	}
	const byClicks = (a: ClickRow, b: ClickRow) =>
		b.clicks - a.clicks ||
		a.surface.localeCompare(b.surface) ||
		a.campaign.localeCompare(b.campaign);
	return {
		byDay: [...byDay.entries()]
			.sort(([a], [b]) => b.localeCompare(a))
			.map(([day, entry]) => ({
				clicks: entry.clicks,
				day,
				rows: entry.rows.sort(byClicks),
			})),
		days,
		from,
		to,
		total,
		totals: [...totals.values()].sort(byClicks),
	};
}

export function registerXpromoRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/tentpoles",
		route(
			Effect.fn("GET /api/renown/tentpoles")(function* (c) {
				const surface = c.req.query("surface");
				if (surface !== undefined && !isSurface(surface)) {
					return yield* refuse(400, "Unknown surface");
				}
				const now = new Date(yield* Clock.currentTimeMillis);
				const config = yield* readRenownConfig;
				const tentpoles = tentpolesFor(
					config.season,
					now,
					seasonScheduleWith(effectiveTunables(config), config.tunables)
				);
				if (surface === undefined) {
					return c.json({ tentpoles }, 200, PUBLIC);
				}
				const resolved = promoFor(surface, tentpoles, now);
				const promo = resolved
					? {
							body: resolved.copy.body,
							campaign: resolved.campaign,
							cta: resolved.copy.cta,
							headline: resolved.copy.headline,
							loud: resolved.loud,
							url: xpromoUrl(resolved, surface),
						}
					: null;
				return c.json({ promo }, 200, PUBLIC);
			})
		)
	);

	app.post(
		"/api/renown/xpromo/click",
		route(
			Effect.fn("POST /api/renown/xpromo/click")(function* (c) {
				// navigator.sendBeacon sends a string body as text/plain.
				const type = c.req.header("content-type")?.toLowerCase() ?? "";
				if (
					!(
						type.startsWith("application/json") || type.startsWith("text/plain")
					)
				) {
					return yield* refuse(415, "Click must be JSON");
				}
				const now = yield* Clock.currentTimeMillis;
				if (!allowClick(clientIp(c), now)) {
					return yield* refuse(429, "Too many clicks", { "Retry-After": "60" });
				}
				const text = yield* Effect.promise(() => c.req.text().catch(() => ""));
				let body: unknown = null;
				try {
					body = JSON.parse(text);
				} catch {
					body = null;
				}
				const click = yield* decode(clickSchema, body, 400, "Invalid click");
				if (!isSurface(click.surface)) {
					return yield* refuse(400, "Unknown surface");
				}
				if (!click.surface.startsWith("renown-")) {
					return yield* refuse(400, "Only Renown surfaces are counted here");
				}
				if (!isKnownCampaign(click.campaign)) {
					return yield* refuse(400, "Unknown campaign");
				}
				const database = yield* Database;
				const key = {
					campaign: click.campaign,
					day: isoDay(now),
					surface: click.surface,
				};
				yield* database
					.run((db) => countClick(db, key))
					.pipe(orUnavailable("Could not count the click"));
				return c.body(null, 204);
			})
		)
	);

	app.get(
		"/api/renown/admin/xpromo",
		route(
			Effect.fn("GET /api/renown/admin/xpromo")(function* (c) {
				yield* requireAdmin(c);
				const days = yield* decode(
					daysSchema,
					c.req.query("days"),
					400,
					"days must be a whole number from 1 to 366"
				);
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const summary = yield* database
					.run((db) => readClickSummary(db, days, now))
					.pipe(orUnavailable("Could not read the cross-promo clicks"));
				return c.json(summary, 200, PRIVATE);
			})
		)
	);
}

/** The unique counter key, created in the background at start. */
export const ensureXpromoIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) =>
			db
				.collection(XPROMO_CLICKS)
				.createIndex({ day: 1, surface: 1, campaign: 1 }, { unique: true })
		)
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the cross-promo click index")
			),
			Effect.orElseSucceed(() => "")
		);
});
