"use client";

// The signed-in merc's head rack (`GET /api/renown/heads`): how many of each
// robot head they keep, up to each kind's cap. Read by a parser, so a bad
// answer never reaches the screen. Rules: game-data robot-heads.ts.

import { env } from "@renown/env/web";
import { type HeadRack, parseHeadRack } from "@renown/game-data";
import { useEffect, useState } from "react";

export type HeadRackAnswer =
	| { status: "loading" }
	| { status: "signed-out" }
	| { status: "down" }
	| { rack: HeadRack; status: "ready" };

export function useRobotHeads(authenticated: boolean): HeadRackAnswer {
	const [answer, setAnswer] = useState<HeadRackAnswer>({ status: "loading" });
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
			.then((response) => (response.ok ? response.json() : null))
			.then((value: unknown) => {
				const rack = parseHeadRack(value);
				setAnswer(rack ? { rack, status: "ready" } : { status: "down" });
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
