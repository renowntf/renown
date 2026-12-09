// System lines of the global chat: the one place that says which moments
// post a line and what it says. The API posts each from the write path where
// it happens (never from a timer), once per moment.
//
//   mission_cleared    a squad cleared a mission (sync of a finished run)
//   objective_cleared  a squad cleared a Raid or an Escort (same sync)
//   record             a timed run set the all-time record (timer runs)
//   australium         a merc struck an Australium achievement coin (sync)
//   party_queue        a party of 4 or more started queuing (queue)
//   server_live        a game server came online (heartbeat)

import { MVM_MISSIONS } from "./mvm-missions";
import { PLAY_PATH } from "./play-addresses";
import { formatRunTime } from "./timer-records";

export const CHAT_SYSTEM_EVENTS = [
	"mission_cleared",
	"objective_cleared",
	"record",
	"australium",
	"party_queue",
	"server_live",
] as const;
export type ChatSystemEvent = (typeof CHAT_SYSTEM_EVENTS)[number];

/** The smallest party whose queue is announced. */
export const CHAT_PARTY_QUEUE_MIN = 4;

export type ChatSystemFacts =
	| {
			event: "mission_cleared";
			mission: string;
			seconds: number;
			server: string;
			stars: number;
	  }
	| {
			event: "objective_cleared";
			mission: string;
			objective: "Raid" | "Escort";
			seconds: number;
			server: string;
	  }
	| {
			event: "record";
			missionId: string;
			mission: string;
			ms: number;
			names: readonly string[];
	  }
	| { achievement: string; event: "australium"; name: string }
	| { event: "party_queue"; playlist: string; size: number }
	| { event: "server_live"; map: string; server: string };

/** A mission's name from its id or popfile ("mvm_decoy" is Doe's Drill). */
export function chatMissionName(missionId: string): string {
	const mission = MVM_MISSIONS.find(
		(entry) => entry.id === missionId || entry.popfile === missionId
	);
	return mission?.name ?? missionId;
}

function names(list: readonly string[]): string {
	if (list.length <= 1) {
		return list[0] ?? "A squad";
	}
	if (list.length > 3) {
		return `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`;
	}
	return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

const clock = (seconds: number) =>
	formatRunTime(seconds * 1000).replace(/\.\d{3}$/, "");

/** What a system line says. */
export function chatSystemText(facts: ChatSystemFacts): string {
	switch (facts.event) {
		case "mission_cleared":
			return `A squad on ${facts.server} cleared ${facts.mission} in ${clock(facts.seconds)} with ${facts.stars} ${facts.stars === 1 ? "star" : "stars"}.`;
		case "objective_cleared":
			return `A squad on ${facts.server} won the ${facts.objective} on ${facts.mission} in ${clock(facts.seconds)}.`;
		case "record":
			return `New record on ${facts.mission}: ${formatRunTime(facts.ms)} by ${names(facts.names)}!`;
		case "australium":
			return `${facts.name} struck the Australium ${facts.achievement} coin!`;
		case "party_queue":
			return `A party of ${facts.size} is queuing for ${facts.playlist}.`;
		case "server_live":
			return `${facts.server} is live on ${facts.map}.`;
	}
}

/** Where the site links a system line, or null. */
export function chatSystemLink(facts: ChatSystemFacts): string | null {
	switch (facts.event) {
		case "mission_cleared":
		case "objective_cleared":
			return "/records";
		case "record":
			return `/records/${facts.missionId}`;
		case "party_queue":
		case "server_live":
			return PLAY_PATH;
		case "australium":
			return null;
	}
}
