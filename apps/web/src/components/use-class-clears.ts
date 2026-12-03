"use client";

// The merc's class clears (`GET /api/renown/class-clears`, game-data
// class-clears.ts): by mission, the classes they completed it as and the
// waves they cleared as each class. The answer is read by a parser, so a
// malformed one never reaches the screen.

import { env } from "@renown/env/web";
import {
	isTfClassId,
	type MissionClassClears,
	missionKey,
	type TfClassId,
} from "@renown/game-data";
import { useEffect, useState } from "react";

export type ClassClearMap = ReadonlyMap<string, MissionClassClears>;

function readWaves(value: unknown): Partial<Record<TfClassId, number[]>> {
	const waves: Partial<Record<TfClassId, number[]>> = {};
	if (!(value && typeof value === "object")) {
		return waves;
	}
	for (const [classId, list] of Object.entries(value)) {
		if (isTfClassId(classId) && Array.isArray(list)) {
			waves[classId] = list.filter(
				(wave): wave is number => Number.isInteger(wave) && wave >= 1
			);
		}
	}
	return waves;
}

/** Reads `{ missions: [...] }`; null when the answer is not class clears. */
export function parseClassClears(value: unknown): ClassClearMap | null {
	if (!(value && typeof value === "object" && "missions" in value)) {
		return null;
	}
	const { missions } = value as { missions: unknown };
	if (!Array.isArray(missions)) {
		return null;
	}
	const map = new Map<string, MissionClassClears>();
	for (const raw of missions) {
		if (!(raw && typeof raw === "object")) {
			continue;
		}
		const entry = raw as Record<string, unknown>;
		if (typeof entry.missionId !== "string") {
			continue;
		}
		const missionId = missionKey(entry.missionId);
		map.set(missionId, {
			classes: Array.isArray(entry.classes)
				? entry.classes.filter(isTfClassId)
				: [],
			missionId,
			roster: entry.roster === true,
			waves: readWaves(entry.waves),
		});
	}
	return map;
}

/** The signed-in merc's class clears, or null when there are none to read. */
export function useClassClears(authenticated: boolean): ClassClearMap | null {
	const [clears, setClears] = useState<ClassClearMap | null>(null);
	useEffect(() => {
		if (!authenticated) {
			setClears(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL("/api/renown/class-clears", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setClears(parseClassClears(answer)))
			.catch(() => {
				// No answer: the sheet shows what every class still pays.
			});
		return () => controller.abort();
	}, [authenticated]);
	return clears;
}
