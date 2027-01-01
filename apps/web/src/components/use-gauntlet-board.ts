"use client";

// The Gauntlet board on Records: GET /api/renown/gauntlet/board, the deepest
// runs of this Gauntlet week and of all time (game-data gauntlet-board.ts).
// The answer is read by parseGauntletBoard, so a malformed one never reaches
// the screen. An API from before Gauntlet answers 404: the board says so.

import { env } from "@renown/env/web";
import {
	type GauntletBoardAnswer,
	parseGauntletBoard,
} from "@renown/game-data";

import { type AskedLoad, useAsked } from "./use-asked";

async function askBoard(
	signal: AbortSignal
): Promise<AskedLoad<GauntletBoardAnswer> | null> {
	let response: Response;
	try {
		response = await fetch(
			new URL("/api/renown/gauntlet/board", env.NEXT_PUBLIC_SERVER_URL),
			{
				cache: "no-store",
				credentials: "include",
				signal,
			}
		);
	} catch (error) {
		if (error instanceof Error && error.name === "AbortError") {
			return null;
		}
		return {
			data: null,
			status: error instanceof TypeError ? "offline" : "error",
		};
	}
	if (response.status === 404) {
		return { data: null, status: "missing" };
	}
	const data = response.ok
		? parseGauntletBoard(await response.json().catch(() => null))
		: null;
	return data ? { data, status: "ready" } : { data: null, status: "error" };
}

/** The Gauntlet board, asked for when the screen opens and on `retry`. */
export function useGauntletBoard() {
	return useAsked(askBoard);
}
