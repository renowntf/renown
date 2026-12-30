"use client";

// The signed-in merc's season pass (see season-pass-view.ts for the answer):
//   GET  /api/renown/season-pass
//   POST /api/renown/season-pass/claim   { rewardId }
// Payouts are the API's: the site asks, the answer is the truth. While there
// is no answer nothing can be claimed. An account without Steam gets
// `steam` from the pass answer (`steam: false`), or from a claim answered
// STEAM_REQUIRED (lib/steam-required.ts); no claim is sent after that. How a
// round of claims goes on is in season-pass-claims.ts.

import { env } from "@renown/env/web";
import { useCallback, useEffect, useRef, useState } from "react";

import { limited } from "@/lib/request-limit";
import type { SteamFeature } from "@/lib/steam-required";
import { askOnTabReturn } from "@/lib/tab-return";

import { claimInTurn, type SeasonPassClaim } from "./season-pass-claims";
import {
	parseSeasonPassState,
	passSteamFeature,
	type SeasonPassState,
} from "./season-pass-view";

const PATH = "/api/renown/season-pass";
/** Coming back to the tab asks for the pass at most this often. */
const RETURN_EVERY_MS = 60_000;

/** The pass as the API has it now, or null when it did not answer one. */
async function readPass(signal?: AbortSignal): Promise<SeasonPassState | null> {
	const response = await fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		credentials: "include",
		signal: limited(signal),
	});
	return response.ok ? parseSeasonPassState(await response.json()) : null;
}

export type SeasonPassSource =
	/** Asking. */
	| "loading"
	/** The API answered: claims are real. */
	| "api"
	/** The pass did not load: nothing can be claimed until it does. */
	| "down"
	/** Not signed in. */
	| "signed-out";

/** @param seasonId The season of the page: the pass is asked for again when it
 *   turns to the next one. */
export function useSeasonPass(
	authenticated: boolean,
	seasonId?: string
): {
	/** Asks for the pass once more, after it did not load. */
	again: () => void;
	busy: boolean;
	/**
	 * Claims each reward in turn; answers how many went through, which ones
	 * were refused, and the feature when the account needs Steam to claim.
	 */
	claim: (rewardIds: readonly string[]) => Promise<SeasonPassClaim>;
	source: SeasonPassSource;
	state: SeasonPassState | null;
	/** Set when the pass answer or a claim says the account needs Steam. */
	steam: SteamFeature | null;
} {
	const [state, setState] = useState<SeasonPassState | null>(null);
	const [steam, setSteam] = useState<SteamFeature | null>(null);
	const [source, setSource] = useState<SeasonPassSource>(
		authenticated ? "loading" : "signed-out"
	);
	const [asked, setAsked] = useState(0);
	const [busy, setBusy] = useState(false);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `asked` asks again.
	useEffect(() => {
		setSteam(null);
		if (!authenticated) {
			setState(null);
			setSource("signed-out");
			return;
		}
		setSource("loading");
		const controller = new AbortController();
		readPass(controller.signal)
			.then((parsed) => {
				setState(parsed);
				// An account without Steam is told so up front: no claim is
				// offered, so none is sent to come back STEAM_REQUIRED.
				setSteam(passSteamFeature(parsed));
				setSource(parsed ? "api" : "down");
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setSource("down");
				}
			});
		return () => controller.abort();
	}, [authenticated, asked]);

	// The level goes up in the game and the season turns over while the page
	// stays open. The pass on screen stays until the new answer is in, and an
	// answer from before a claim is old.
	const claims = useRef(0);
	const live = source === "api";
	useEffect(() => {
		if (!live) {
			return;
		}
		const controller = new AbortController();
		const stop = askOnTabReturn(() => {
			const before = claims.current;
			readPass(controller.signal)
				.then((parsed) => {
					if (parsed && claims.current === before) {
						setState(parsed);
						setSteam(passSteamFeature(parsed));
					}
				})
				// No answer: the pass on screen stays.
				.catch(() => undefined);
		}, RETURN_EVERY_MS);
		return () => {
			controller.abort();
			stop();
		};
	}, [live]);
	const season = useRef(seasonId);
	useEffect(() => {
		if (season.current !== seasonId) {
			season.current = seasonId;
			setAsked((times) => times + 1);
		}
	}, [seasonId]);

	const again = useCallback(() => setAsked((times) => times + 1), []);

	const claim = useCallback(
		async (rewardIds: readonly string[]) => {
			if (rewardIds.length === 0 || steam) {
				return { done: 0, kept: [], steam };
			}
			if (source !== "api") {
				return { done: 0, kept: [], steam: null };
			}
			setBusy(true);
			claims.current += 1;
			const round = await claimInTurn(
				rewardIds,
				(rewardId) =>
					fetch(new URL(`${PATH}/claim`, env.NEXT_PUBLIC_SERVER_URL), {
						body: JSON.stringify({ rewardId }),
						credentials: "include",
						headers: { "Content-Type": "application/json" },
						method: "POST",
						signal: limited(),
					}),
				setState,
				readPass
			);
			claims.current += 1;
			if (round.steam) {
				setSteam(round.steam);
			}
			setBusy(false);
			return round;
		},
		[source, steam]
	);

	return { again, busy, claim, source, state, steam };
}
