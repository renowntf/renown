"use client";

// The signed-in merc's backpack (`GET /api/renown/heads`): how many of each
// robot head they keep, up to each kind's cap. Read by a parser, so a bad
// answer never reaches the screen. Rules: game-data robot-heads.ts.

import { env } from "@renown/env/web";
import { type HeadBackpack, parseHeadBackpack } from "@renown/game-data";
import { useEffect, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

export type HeadBackpackAnswer =
	| { status: "loading" }
	| { status: "signed-out" }
	| { status: "down" }
	| { feature: SteamFeature; status: "steam" }
	| { backpack: HeadBackpack; status: "ready" };

export function useRobotHeads(authenticated: boolean): HeadBackpackAnswer {
	const [answer, setAnswer] = useState<HeadBackpackAnswer>({
		status: "loading",
	});
	useEffect(() => {
		if (!authenticated) {
			setAnswer({ status: "signed-out" });
			return;
		}
		setAnswer({ status: "loading" });
		const controller = new AbortController();
		fetch(new URL("/api/renown/heads", env.NEXT_PUBLIC_SERVER_URL), {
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
	}, [authenticated]);
	return answer;
}
