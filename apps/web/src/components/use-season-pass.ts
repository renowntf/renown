"use client";

// The signed-in merc's season pass (see season-pass-view.ts for the answer):
//   GET  /api/renown/season-pass
//   POST /api/renown/season-pass/claim   { rewardId }
// Payouts are the API's: the site asks, the answer is the truth. Until the
// API has the pass (404 or no answer), claims are kept on this page only, so
// the screen can be tried; the sheet says so.

import { env } from "@renown/env/web";
import { useCallback, useEffect, useState } from "react";

import { parseSeasonPassState, type SeasonPassState } from "./season-pass-view";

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

export function useSeasonPass(authenticated: boolean): {
	busy: boolean;
	/** Claims each reward in turn; answers how many went through. */
	claim: (rewardIds: readonly string[]) => Promise<number>;
	/** Claimed on this page while the API has no pass. */
	localClaims: ReadonlySet<string>;
	source: SeasonPassSource;
	state: SeasonPassState | null;
} {
	const [state, setState] = useState<SeasonPassState | null>(null);
	const [source, setSource] = useState<SeasonPassSource>(
		authenticated ? "loading" : "signed-out"
	);
	const [localClaims, setLocalClaims] = useState<ReadonlySet<string>>(
		() => new Set()
	);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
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
			if (rewardIds.length === 0) {
				return 0;
			}
			if (source !== "api") {
				if (source !== "preview") {
					return 0;
				}
				setLocalClaims((before) => new Set([...before, ...rewardIds]));
				return rewardIds.length;
			}
			setBusy(true);
			let done = 0;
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
			return done;
		},
		[source]
	);

	return { busy, claim, localClaims, source, state };
}
