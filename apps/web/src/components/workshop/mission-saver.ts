// Saves a mission while its maker works on it: a short pause after the last
// change, one save at a time, always the newest version. A save that did not
// get through is sent again; one the API refuses waits for the next change.
// Timers and the request come from outside, so it is tested without either.

import {
	type OwnPlayerMission,
	type PlayerMission,
	readPlayerMission,
} from "@renown/game-data";

/** The pause after a change before it is saved. */
export const SAVE_PAUSE_MS = 1200;
/** The pause before a save that did not get through is sent again. */
export const RETRY_PAUSE_MS = 5000;

export type SaveAnswer =
	| { kind: "saved"; own: OwnPlayerMission }
	/** Someone changed it since: another tab, or a save whose answer got lost. */
	| { kind: "changed"; message: string }
	/** This version is not taken. `over` when no other version will be. */
	| { kind: "refused"; message: string; over: boolean }
	/** Did not get through: offline, too fast, signed out, or the API is
	 * away. */
	| { kind: "later"; message: string; waitMs?: number };

export type SaveState =
	| { kind: "idle" }
	| { kind: "waiting" }
	| { kind: "saving" }
	| { kind: "saved" }
	| { kind: "retrying"; message: string }
	| { kind: "refused"; message: string; over: boolean };

export interface MissionSaver {
	/** The mission as it is on the screen now. */
	edit: (mission: PlayerMission) => void;
	/** Saves now. True when everything on the screen is saved. */
	flush: () => Promise<boolean>;
	/** The save this editor goes on from; 0 while there is none. */
	revision: () => number;
	/** The page goes away: one last save, and no timers after it. False when
	 * a change is lost with it and the maker was not told before. */
	stop: () => Promise<boolean>;
}

const same = (left: PlayerMission, right: PlayerMission) =>
	JSON.stringify(left) === JSON.stringify(right);

/** Whether the API's copy is what was sent: it trims and cleans the text. */
function isSent(stored: PlayerMission, sent: PlayerMission): boolean {
	const read = readPlayerMission(sent);
	return "value" in read && same(stored, read.value);
}

export function missionSaver({
	mission,
	onSaved,
	onState,
	read,
	revision: first,
	send,
}: {
	/** The mission as the API has it, or a new one nothing is saved of. */
	mission: PlayerMission;
	onSaved: (own: OwnPlayerMission) => void;
	onState: (state: SaveState) => void;
	/** The mission as the API has it now; null when it cannot say. */
	read: () => Promise<OwnPlayerMission | null>;
	/** 0 while the API does not have the mission. */
	revision: number;
	send: (mission: PlayerMission, revision: number) => Promise<SaveAnswer>;
}): MissionSaver {
	let revision = first;
	let latest = mission;
	let saved = mission;
	/** Sent, and no answer came: the API may have any of them. */
	let unanswered: PlayerMission[] = [];
	let timer: ReturnType<typeof setTimeout> | null = null;
	let running: Promise<void> | null = null;
	let over = false;
	let stopped = false;

	const unsaved = () => latest !== saved || unanswered.length > 0;

	function clearPlan() {
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
	}

	function plan(ms: number) {
		clearPlan();
		timer = stopped ? null : setTimeout(push, ms);
	}

	/** Plans a save of what is on the screen, or says there is none to do. */
	function goOn() {
		if (unsaved()) {
			onState({ kind: "waiting" });
			plan(SAVE_PAUSE_MS);
			return;
		}
		clearPlan();
		onState({ kind: revision === 0 ? "idle" : "saved" });
	}

	function done(own: OwnPlayerMission, sent: PlayerMission) {
		revision = own.revision;
		saved = sent;
		unanswered = [];
		onSaved(own);
		goOn();
	}

	/** A save whose answer got lost looks like someone else's: when the API
	 * holds one of those sent then, go on from there. */
	async function afterLostSave(
		refusal: SaveAnswer,
		sent: PlayerMission
	): Promise<SaveAnswer> {
		if (unanswered.length === 0) {
			return refusal;
		}
		const own = await read();
		if (!own) {
			return { kind: "later", message: "The last save is not confirmed yet." };
		}
		if (!unanswered.some((lost) => isSent(own.mission, lost))) {
			return refusal;
		}
		revision = own.revision;
		unanswered = [];
		return await send(sent, revision);
	}

	async function save() {
		const sent = latest;
		onState({ kind: "saving" });
		let answer = await send(sent, revision);
		if (answer.kind === "changed") {
			answer = await afterLostSave(answer, sent);
		}
		switch (answer.kind) {
			case "saved":
				done(answer.own, sent);
				break;
			case "later":
				if (!unanswered.includes(sent)) {
					unanswered.push(sent);
				}
				onState({ kind: "retrying", message: answer.message });
				plan(answer.waitMs ?? RETRY_PAUSE_MS);
				break;
			case "changed":
				over = true;
				onState({ kind: "refused", message: answer.message, over });
				break;
			default:
				over = answer.over;
				onState({ kind: "refused", message: answer.message, over });
				if (latest !== sent && !over) {
					goOn();
				}
		}
	}

	function push(): Promise<void> {
		clearPlan();
		if (!running && unsaved() && !over) {
			running = save().finally(() => {
				running = null;
			});
		}
		return running ?? Promise.resolve();
	}

	async function flush(): Promise<boolean> {
		// A save already on its way may carry an older version.
		const older = running !== null;
		await push();
		if (older && unsaved()) {
			await push();
		}
		return !unsaved();
	}

	return {
		edit(next) {
			latest = next;
			if (over) {
				return;
			}
			if (running) {
				// Its end plans the next.
				onState({ kind: "waiting" });
			} else {
				goOn();
			}
		},
		flush,
		revision: () => revision,
		async stop() {
			stopped = true;
			return (await flush()) || over;
		},
	};
}
