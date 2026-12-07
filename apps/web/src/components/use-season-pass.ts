"use client";

// The signed-in merc's season pass (see season-pass-view.ts for the answer):
//   GET  /api/renown/season-pass
//   POST /api/renown/season-pass/claim   { rewardId }
// Payouts are the API's: the site asks, the answer is the truth. Until the
// API has the pass (404 or no answer), claims are kept on this page only, so
// the screen can be tried; the sheet says so. An account without Steam gets
// `steam` from the pass answer (`steam: false`), or from a claim answered
// STEAM_REQUIRED (lib/steam-required.ts); no claim is sent after that.

import { env } from "@renown/env/web";
import { useCallback, useEffect, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

import {
	parseSeasonPassState,
	passSteamFeature,
	type SeasonPassState,
} from "./season-pass-view";

const PATH = "/api/renown/season-pass";

export type SeasonPassSource =
	/** Asking. */
	| "loading"
	/** The API answered: claims are real. */
	| "api"
	/** No pass on this API yet: claims are a preview on this page. */
	| "preview"
	/** Not signed in. */
	| "signed-out";

export interface SeasonPassClaim {
	done: number;
	steam: SteamFeature | null;
}

export function useSeasonPass(authenticated: boolean): {
	busy: boolean;
	/**
	 * Claims each reward in turn; answers how many went through, and the
	 * feature when the account needs Steam to claim.
	 */
	claim: (rewardIds: readonly string[]) => Promise<SeasonPassClaim>;
	/** Claimed on this page while the API has no pass. */
	localClaims: ReadonlySet<string>;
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
	const [localClaims, setLocalClaims] = useState<ReadonlySet<string>>(
		() => new Set()
	);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		setSteam(null);
		if (!authenticated) {
			setState(null);
			setSource("signed-out");
			return;
		}
		setSource("loading");
		const controller = new AbortController();
		fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => {
				const parsed = parseSeasonPassState(answer);
				setState(parsed);
				// An account without Steam is told so up front: no claim is
				// offered, so none is sent to come back STEAM_REQUIRED.
				setSteam(passSteamFeature(parsed));
				setSource(parsed ? "api" : "preview");
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setSource("preview");
				}
			});
		return () => controller.abort();
	}, [authenticated]);

	const claim = useCallback(
		async (rewardIds: readonly string[]) => {
			if (rewardIds.length === 0 || steam) {
				return { done: 0, steam };
			}
			if (source !== "api") {
				if (source !== "preview") {
					return { done: 0, steam: null };
				}
				setLocalClaims((before) => new Set([...before, ...rewardIds]));
				return { done: rewardIds.length, steam: null };
			}
			setBusy(true);
			let done = 0;
			let needs: SteamFeature | null = null;
			try {
				for (const rewardId of rewardIds) {
					const response = await fetch(
						new URL(`${PATH}/claim`, env.NEXT_PUBLIC_SERVER_URL),
						{
							body: JSON.stringify({ rewardId }),
							credentials: "include",
							headers: { "Content-Type": "application/json" },
							method: "POST",
						}
					);
					needs = await steamRequiredIn(response);
					if (needs) {
						setSteam(needs);
						break;
					}
					const next = response.ok
						? parseSeasonPassState(await response.json())
						: null;
					if (!next) {
						break;
					}
					setState(next);
					if (next.claimed.includes(rewardId)) {
						done++;
					}
				}
			} catch {
				// The network went: what was claimed stays claimed.
			} finally {
				setBusy(false);
			}
			return { done, steam: needs };
		},
		[source, steam]
	);

	return { busy, claim, localClaims, source, state, steam };
}
