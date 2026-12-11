"use client";

// The signed-in merc's backpack (`GET /api/renown/heads`): how many of each
// robot head they keep, up to each kind's cap. Read by a parser, so a bad
// answer never reaches the screen. Rules: game-data robot-heads.ts.
// The read goes through patientFetch (8 s a try, three tries), so it always
// ends; "down" comes with `retry` for the page's Retry button.

import { env } from "@renown/env/web";
import { type HeadBackpack, parseHeadBackpack } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { patientFetch } from "@/lib/patient-fetch";
import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

const readHeads = patientFetch();

export type HeadBackpackAnswer =
	| { status: "loading" }
	| { status: "signed-out" }
	| { status: "down" }
	| { feature: SteamFeature; status: "steam" }
	| { backpack: HeadBackpack; status: "ready" };

export function useRobotHeads(
	authenticated: boolean
): HeadBackpackAnswer & { retry: () => void } {
	const [answer, setAnswer] = useState<HeadBackpackAnswer>({
		status: "loading",
	});
	const [tries, setTries] = useState(0);
	const retry = useCallback(() => setTries((count) => count + 1), []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again (Retry)
	useEffect(() => {
		if (!authenticated) {
			setAnswer({ status: "signed-out" });
			return;
		}
		setAnswer({ status: "loading" });
		const controller = new AbortController();
		readHeads(new URL("/api/renown/heads", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				const feature = await steamRequiredIn(response);
				if (feature) {
					setAnswer({ feature, status: "steam" });
					return;
				}
				const backpack = parseHeadBackpack(
					response.ok ? await response.json() : null
				);
				setAnswer(
					backpack ? { backpack, status: "ready" } : { status: "down" }
				);
			})
			.catch((error: unknown) => {
				if (!controller.signal.aborted) {
					setAnswer({ status: "down" });
				}
				return error;
			});
		return () => controller.abort();
	}, [authenticated, tries]);
	return { ...answer, retry };
}
