"use client";

// Daily duty (game-data daily-duty.ts) for the signed-in merc:
//   GET  /api/renown/daily-duty    the card
//   POST /api/renown/daily-duty    punches in for today
// Both answer with the whole card. Clearing a wave in game also punches the
// day; the API decides, the site only asks. A malformed answer never reaches
// the screen. An account without Steam gets `steam` (lib/steam-required.ts).

import { env } from "@renown/env/web";
import type { DailyDuty } from "@renown/game-data";
import { DUTY_MAX_REROLLS, DUTY_MAX_SLIPS } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: 0;
}

export function parseDailyDuty(value: unknown): DailyDuty | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	if (typeof answer.streak !== "number" || typeof answer.today !== "boolean") {
		return null;
	}
	const boost = answer.boostUntil;
	return {
		best: whole(answer.best),
		boostUntil:
			typeof boost === "string" && !Number.isNaN(Date.parse(boost))
				? boost
				: null,
		rerolls: Math.min(whole(answer.rerolls), DUTY_MAX_REROLLS),
		slips: Math.min(whole(answer.slips), DUTY_MAX_SLIPS),
		streak: whole(answer.streak),
		today: answer.today,
		todayBy:
			answer.todayBy === "game" || answer.todayBy === "site"
				? answer.todayBy
				: null,
		total: whole(answer.total),
	};
}

const PATH = "/api/renown/daily-duty";

export function useDailyDuty(authenticated: boolean): {
	busy: boolean;
	duty: DailyDuty | null;
	punch: () => Promise<boolean>;
	steam: SteamFeature | null;
} {
	const [duty, setDuty] = useState<DailyDuty | null>(null);
	const [steam, setSteam] = useState<SteamFeature | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (!authenticated) {
			setDuty(null);
			setSteam(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				setSteam(await steamRequiredIn(response));
				setDuty(parseDailyDuty(response.ok ? await response.json() : null));
			})
			.catch(() => {
				// No daily duty on this API: the card stays hidden.
			});
		return () => controller.abort();
	}, [authenticated]);

	const punch = useCallback(async () => {
		setBusy(true);
		try {
			const response = await fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
				credentials: "include",
				method: "POST",
			});
			const next = response.ok ? parseDailyDuty(await response.json()) : null;
			if (next) {
				setDuty(next);
			}
			return next !== null;
		} catch {
			return false;
		} finally {
			setBusy(false);
		}
	}, []);

	return { busy, duty, punch, steam };
}
