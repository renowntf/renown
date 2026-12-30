// What a shared mission's page says about playing it on a Renown server, from
// the API's answer.

import type {
	PlayerMissionPlayAnswer,
	PlayerMissionRun,
} from "@renown/game-data";

/** While a server loads the mission: it reports every half a minute. */
const SOON_MS = 4000;
const IDLE_MS = 20_000;

/** How long until the page asks again. */
export function askAgainMs(answer: PlayerMissionPlayAnswer | null): number {
	return answer?.run?.state === "starting" ? SOON_MS : IDLE_MS;
}

/** Whether an answer shows that the start or the stop of a mission was made. */
export function changeMade(
	change: "start" | "stop",
	id: string,
	{ run }: PlayerMissionPlayAnswer
): boolean {
	const running = run?.missionId === id && run.state !== "ended";
	return change === "start" ? running : !running;
}

export const WORTH_NOTHING = "It pays no XP, no drops and no records.";

/** Where the run is, in one line. */
export function runWords(run: PlayerMissionRun): string {
	if (run.state === "ended") {
		return run.ended ?? "The run is over.";
	}
	return run.state === "ready"
		? `${run.server} is ready. Only your party can join.`
		: `${run.server} is loading it. This takes a minute or two.`;
}

/** Who the server is for. */
export function partyWords(party: number): string {
	return party > 1 ? `your party of ${party}` : "you";
}
