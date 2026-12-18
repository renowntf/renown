"use client";

// The merc's robot log, as the game reports it to the API: every robot met,
// how many times seen and helped destroyed, and where it was first met
// (`GET /api/renown/robots`, built by Engineering). The answer is read by a
// parser, so a malformed answer never reaches the screen. Until the API
// answers, the Book falls back to the robots of the missions you cleared.

import { env } from "@renown/env/web";
import type { MvmRobotDefinition } from "@renown/game-data";
import { BOOK_ROBOTS, isHalloweenBossId } from "@renown/game-data";
import { useEffect, useState } from "react";

/** What the site keeps of one log entry, by the roster's robot id. */
export interface RobotLogLine {
	destroyed: number;
	firstMission: string;
	firstSeenAt: string;
	seen: number;
}

export type RobotLogMap = ReadonlyMap<string, RobotLogLine>;

const ROSTER_IDS = new Set(BOOK_ROBOTS.map((robot) => robot.id));

/** The roster's id for a log entry. A giant with no name of its own is
 * logged under its class ("heavy" with giant set); the Book files it with
 * the class's giant ("giant-heavy"). */
export function rosterIdFor(entry: { giant: boolean; id: string }): string {
	if (entry.giant && !entry.id.startsWith("giant-")) {
		const giant = `giant-${entry.id}`;
		if (ROSTER_IDS.has(giant)) {
			return giant;
		}
	}
	return entry.id;
}

function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: 0;
}

/** Reads the Halloween bosses of `{ bosses: [...] }` into the log, under
 *  their Book ids ("halloween-merasmus"). Destroyed is how often the merc
 *  helped defeat one. */
function readBosses(bosses: unknown, map: Map<string, RobotLogLine>): void {
	if (!Array.isArray(bosses)) {
		return;
	}
	for (const raw of bosses) {
		if (!(raw && typeof raw === "object")) {
			continue;
		}
		const entry = raw as Record<string, unknown>;
		if (!isHalloweenBossId(entry.id)) {
			continue;
		}
		map.set(entry.id as string, {
			destroyed: count(entry.defeated),
			firstMission:
				typeof entry.firstMission === "string" ? entry.firstMission : "",
			firstSeenAt:
				typeof entry.firstSeenAt === "string" ? entry.firstSeenAt : "",
			seen: count(entry.seen),
		});
	}
}

/** Reads `{ robots: [...], bosses: [...] }`; null when the answer is not a
 *  robot log. */
export function parseRobotLog(value: unknown): RobotLogMap | null {
	if (!(value && typeof value === "object" && "robots" in value)) {
		return null;
	}
	const { bosses, robots } = value as { bosses?: unknown; robots: unknown };
	if (!Array.isArray(robots)) {
		return null;
	}
	const map = new Map<string, RobotLogLine>();
	readBosses(bosses, map);
	for (const raw of robots) {
		if (!(raw && typeof raw === "object")) {
			continue;
		}
		const entry = raw as Record<string, unknown>;
		if (typeof entry.id !== "string") {
			continue;
		}
		const id = rosterIdFor({ giant: entry.giant === true, id: entry.id });
		const before = map.get(id);
		map.set(id, {
			destroyed: (before?.destroyed ?? 0) + count(entry.destroyed),
			firstMission:
				before?.firstMission ??
				(typeof entry.firstMission === "string" ? entry.firstMission : ""),
			firstSeenAt:
				before?.firstSeenAt ??
				(typeof entry.firstSeenAt === "string" ? entry.firstSeenAt : ""),
			seen: (before?.seen ?? 0) + count(entry.seen),
		});
	}
	return map;
}

/** The signed-in merc's robot log, or null when there is none to read. */
export function useRobotLog(authenticated: boolean): RobotLogMap | null {
	const [log, setLog] = useState<RobotLogMap | null>(null);
	useEffect(() => {
		if (!authenticated) {
			setLog(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL("/api/renown/robots", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setLog(parseRobotLog(answer)))
			.catch(() => {
				// No log: the Book keeps to cleared missions.
			});
		return () => controller.abort();
	}, [authenticated]);
	return log;
}

/** Whether the log has met a robot. */
export function loggedLine(
	log: RobotLogMap | null | undefined,
	robot: Pick<MvmRobotDefinition, "id">
): RobotLogLine | undefined {
	return log?.get(robot.id);
}
