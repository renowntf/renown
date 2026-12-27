import {
	AOT_SERVER_TYPE,
	findPlaylistEntryIndex,
	getPlaylistNextMap,
	getPlaylistStates,
	isPlaylistId,
	MODIFIERS,
	modifiersForMission,
	modifiersForServer,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { type AppEnv, decode, refuse, route } from "../http";
import { recordPlaylistWindows } from "../playlist-rotation-store";
import { playlistServerQuerySchema } from "../schemas";
import { applyServerOrder, walkInSwitch } from "../server-orders";
import { GameServers } from "../services/game-servers";
import { readRenownConfig } from "../store";
import { PUBLIC_BRIEF } from "./portal-headers";

/** The playlist schedule, for the site and for the game servers that run it. */
export function registerPlaylistRoutes(app: Hono<AppEnv>): void {
	// The playlist schedule: every playlist's current and next window. Public
	// and identical for every visitor, so shared caches may hold it briefly.
	app.get(
		"/api/renown/playlists",
		route(
			Effect.fn("GET /api/renown/playlists")(function* (c) {
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				const playlists = getPlaylistStates(now, config);
				// The admin rotation page's history: each window as served.
				yield* recordPlaylistWindows(playlists, config, now);
				return c.json(
					{
						generatedAt: now.toISOString(),
						modifiers: MODIFIERS,
						playlists,
					},
					200,
					PUBLIC_BRIEF
				);
			})
		)
	);

	// What a game server on a playlist should run now and load next. The plugin
	// calls it at every map start with its current map and popfile. Public: it
	// only exposes the schedule. A game server that names itself and sends the
	// sync token also gets the mission the queue ordered from it: until it
	// runs that mission, its map counts as out of the window and the ordered
	// mission is what comes next, so an empty server loads it at once. An
	// order for another playlist sends `switchPlaylist` instead, and so does
	// the walk-in rule for an empty server with no order (server-pool.ts),
	// unless an admin's sm_renown_mode holds it (`held=admin`, #151).
	// The server names the modifiers its plugin build runs (`modifiers`, #195)
	// and is told a newer one only when it is on that list.
	// A server on Attack on Teufort, off every playlist, asks as "aot" and
	// hears only `switchPlaylist`.
	app.get(
		"/api/renown/playlists/:playlistId/server",
		route(
			Effect.fn("GET /api/renown/playlists/:playlistId/server")(function* (c) {
				const playlistId = c.req.param("playlistId");
				const query = yield* decode(
					playlistServerQuerySchema,
					{
						held: c.req.query("held"),
						map: c.req.query("map"),
						modifiers: c.req.query("modifiers"),
						popfile: c.req.query("popfile"),
						side: c.req.query("side"),
					},
					400,
					"Invalid playlist server query"
				);
				const serverId = c.req.query("serverId") ?? "";
				const gameServers = yield* GameServers;
				const trusted =
					gameServers.isKnown(serverId) &&
					gameServers.authorizes(c.req.header("authorization"));
				if (playlistId === AOT_SERVER_TYPE) {
					// A failed read leaves the server where it is.
					const ordered = trusted
						? yield* applyServerOrder(
								serverId,
								AOT_SERVER_TYPE,
								[],
								undefined
							).pipe(Effect.orElseSucceed(() => undefined))
						: undefined;
					const switchTo =
						ordered?.switchTo ??
						(trusted && !ordered
							? yield* walkInSwitch(
									serverId,
									AOT_SERVER_TYPE,
									query.held === "admin"
								).pipe(
									Effect.orElseSucceed(() => undefined)
								)
							: undefined);
					return c.json({ playlistId, switchPlaylist: switchTo ?? null }, 200, {
						"Cache-Control": "no-store",
					});
				}
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				if (!isPlaylistId(playlistId)) {
					return yield* refuse(404, "Unknown playlist");
				}
				const state = getPlaylistStates(now, config).find(
					(entry) => entry.playlist.id === playlistId
				);
				if (!state) {
					return yield* refuse(404, "Unknown playlist");
				}
				const map = query.map || null;
				const popfile = query.popfile || null;
				const entries = state.current.entries;
				// The side picks between an Attack and a Defend entry of one
				// popfile (#177).
				const side = query.side || null;
				const current = entries[
					findPlaylistEntryIndex(entries, {
						aotSide: side,
						mapId: map,
						popfile,
					})
				] as (typeof entries)[number] | undefined;
				const scheduled = getPlaylistNextMap(
					playlistId,
					now,
					{
						aotSide: current?.aotSide ?? side,
						mapId: current?.mapId ?? map,
						popfile: current?.popfile ?? popfile,
					},
					config
				);
				// A failed read of the order leaves the usual rotation.
				const ordered = trusted
					? yield* applyServerOrder(
							serverId,
							playlistId,
							entries,
							current
						).pipe(Effect.orElseSucceed(() => undefined))
					: undefined;
				// With no order, an empty server may be moved to a walk-in type
				// that has no server.
				const walkIn =
					trusted && !ordered
						? yield* walkInSwitch(
								serverId,
								playlistId,
								query.held === "admin"
							).pipe(
								Effect.orElseSucceed(() => undefined)
							)
						: undefined;
				const next = ordered?.next
					? { ...scheduled, entry: ordered.next }
					: scheduled;
				const endsAt = Date.parse(state.current.endsAt);
				// Only the modifiers this server's plugin build can run (#195), with
				// the Bot Multiplier at the level this mission runs it (#197).
				const modifiers = modifiersForServer(
					modifiersForMission(state.current.modifiers, current?.botMultiplier),
					query.modifiers
				);
				return c.json(
					{
						// The side of the AOT mission it runs (#177): null on MvM.
						aotSide: current?.aotSide ?? null,
						inWindow: Boolean(current) && ordered?.loaded !== false,
						mode: current?.mode ?? state.playlist.mode,
						modifierCsv: modifiers.join(","),
						modifiers,
						next: {
							// The side the server sets before it loads the
							// next AOT mission, and keeps all of it (#177).
							aotSide: next.entry.aotSide,
							mapId: next.entry.mapId,
							mode: next.entry.mode,
							popfile: next.entry.popfile,
							startWave: next.entry.startWave,
							title: next.entry.title,
							// Set for a Steam Workshop map: the game server
							// loads it by this id, not by a file in maps/.
							workshopId: next.entry.workshopId,
						},
						// The playlist's timed team objective: "none", "raid",
						// "escort", "civilian" or "fort". An older API sends
						// none of it.
						objective: next.objective,
						playlistId,
						popfile: current?.popfile ?? null,
						startWave: current?.startWave ?? 1,
						// Set when the queue took this empty server over for
						// another type, or the walk-in rule moves it: the
						// server switches to it ("aot": Attack on Teufort).
						switchPlaylist: ordered?.switchTo ?? walkIn ?? null,
						title: current?.title ?? null,
						windowEndsAt: state.current.endsAt,
						windowEndsInSeconds: Math.max(
							0,
							Math.round((endsAt - now.getTime()) / 1000)
						),
						xpMultiplier: next.xpMultiplier,
					},
					200,
					{ "Cache-Control": "no-store" }
				);
			})
		)
	);
}
