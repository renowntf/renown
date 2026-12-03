"use client";

// One level board from `GET /api/renown/leaderboards?scope=class&class=pyro`
// (or classes, weapon, quartermaster). Public, like the other boards.
// `extra` adds query params the route may take later (a country filter).

import { env } from "@renown/env/web";
import type { LevelBoardEntry } from "@renown/game-data";
import { parseLevelBoard } from "@renown/game-data";
import { useEffect, useState } from "react";

import { type LevelBoardRoute, levelBoardQuery } from "./level-boards-view";

export type LevelBoardState =
	| { status: "loading" }
	| { status: "missing" }
	| { entries: LevelBoardEntry[]; status: "ready" };

export function useLevelBoard(
	route: LevelBoardRoute | null,
	extra: Readonly<Record<string, string>> = {}
): LevelBoardState {
	const query = route
		? [levelBoardQuery(route), new URLSearchParams(extra).toString()]
				.filter(Boolean)
				.join("&")
		: null;
	const [state, setState] = useState<LevelBoardState>({ status: "loading" });
	useEffect(() => {
		if (!query) {
			setState({ status: "missing" });
			return;
		}
		setState({ status: "loading" });
		const controller = new AbortController();
		fetch(
			new URL(`/api/renown/leaderboards?${query}`, env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", signal: controller.signal }
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((value: unknown) =>
				setState(
					value === null
						? { status: "missing" }
						: { entries: parseLevelBoard(value), status: "ready" }
				)
			)
			.catch(() => {
				if (!controller.signal.aborted) {
					setState({ status: "missing" });
				}
			});
		return () => controller.abort();
	}, [query]);
	return state;
}
