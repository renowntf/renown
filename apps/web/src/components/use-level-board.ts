"use client";

// One level board from `GET /api/renown/leaderboards?scope=class&class=pyro`
// (or classes, weapon, quartermaster). Public, like the other boards. Every
// board the site offers is one the route answers (level-boards-routes.test),
// so "failed" is only a request that did not come back.
// `extra` adds query params, such as the region (region-filter.tsx).

import { env } from "@renown/env/web";
import type { LevelBoardEntry } from "@renown/game-data";
import { parseLevelBoard } from "@renown/game-data";
import { useEffect, useState } from "react";

import { type LevelBoardRoute, levelBoardQuery } from "./level-boards-view";
import { useLoadAgain } from "./use-load-again";

export type LevelBoardState =
	| { status: "loading" }
	| { status: "failed" }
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
	const [turn, setTurn] = useState(0);
	useLoadAgain(() => setTurn((last) => last + 1));
	// biome-ignore lint/correctness/useExhaustiveDependencies: another turn asks again
	useEffect(() => {
		if (!query) {
			setState({ status: "failed" });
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
						? { status: "failed" }
						: { entries: parseLevelBoard(value), status: "ready" }
				)
			)
			.catch(() => {
				if (!controller.signal.aborted) {
					setState({ status: "failed" });
				}
			});
		return () => controller.abort();
	}, [query, turn]);
	return state;
}
