"use client";

// The values the daily duty pays with, as the API pays them: GET
// /api/renown/tunables answers the public sections (dailyDuty and
// streakRewards among them) of what Admin set, over the defaults. The card
// works those through the same game-data rules the API pays by
// (dutyDayBarsWith and the rest), so what it prints is what lands. Until the
// answer is in, or when the API cannot say, the defaults stand.

import { env } from "@renown/env/web";
import { DEFAULT_TUNABLES, type TunableValues } from "@renown/game-data";
import { useEffect, useState } from "react";

import { parseTunablesAnswer } from "./portal/daily-duty-lines";

const PATH = "/api/renown/tunables";
const TIMEOUT_MS = 8000;

let loading: Promise<TunableValues> | null = null;

function loadTunables(): Promise<TunableValues> {
	loading ??= fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
		signal: AbortSignal.timeout(TIMEOUT_MS),
	})
		.then(async (response) =>
			parseTunablesAnswer(response.ok ? await response.json() : null)
		)
		.catch(() => {
			// Ask again next time; the defaults stand meanwhile.
			loading = null;
			return DEFAULT_TUNABLES;
		});
	return loading;
}

export function useDutyTunables(): TunableValues {
	const [values, setValues] = useState<TunableValues>(DEFAULT_TUNABLES);
	useEffect(() => {
		let live = true;
		loadTunables().then((next) => {
			if (live) {
				setValues(next);
			}
		});
		return () => {
			live = false;
		};
	}, []);
	return values;
}
