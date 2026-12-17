import type { PlaylistId } from "@renown/game-data";
import { PLAYLIST_IDS } from "@renown/game-data";
import { z } from "zod";

// Field schemas that several request schemas share (schemas.ts and the
// modules it gathers). Zod schemas never change once built, so one copy
// serves every schema that uses it.

/** A short lowercase id: a game server's id or a season's id. */
export const shortIdSchema = z.string().regex(/^[a-z0-9_-]{1,32}$/);

/** A SteamID64 or an older STEAM_X:Y:Z id, as a game server sends it. */
export const anySteamIdSchema = z
	.string()
	.regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/);

/** A SteamID64 only. */
export const steamId64Schema = z.string().regex(/^[0-9]{17}$/);

/** A map name such as mvm_coaltown. */
export const mapIdSchema = z.string().regex(/^[a-z0-9_]{1,64}$/);

/** The side of an AOT mission (game-data aot-routes.ts, issue #177). */
export const aotSideSchema = z.enum(["attack", "defend"]);

/** The modes a game server runs. */
export const gameModeSchema = z.enum(["rift", "expedition", "aot"]);

export const playlistIdSchema = z.enum(
	PLAYLIST_IDS as unknown as [PlaylistId, ...PlaylistId[]]
);
