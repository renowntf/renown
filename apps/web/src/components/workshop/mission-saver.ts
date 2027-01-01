// Saves a mission while its maker works on it: a short pause after the last
// change, one save at a time, always the newest version. A save that did not
// get through is sent again; one the API refuses waits for the next change.
// Timers and the request come from outside, so it is tested without either.

import type { OwnPlayerMission, PlayerMission } from "@renown/game-data";

import { isSent, type MissionDraft } from "./mission-draft";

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
	/** A new mission under an id that is somebody else's. */
	| { kind: "taken"; message: string }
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
	/** Goes on from a newer save of another tab. False when there is work here
	 * that is not saved, or the save is not newer. */
	adopt: (own: OwnPlayerMission) => boolean;
	/** Whether closing the tab now loses work: a last save cannot be sent. */
	atRisk: () => boolean;
	/** Saves now, then goes on from a newer save of another tab and gives it.
	 * "unsaved" when work here is not saved, "newest" when nothing is newer:
	 * then only what became of its page is told (`onSaved`). */
	catchUp: () => Promise<OwnPlayerMission | "newest" | "unsaved">;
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

export function missionSaver({
	mission,
	onKeep,
	onSaved,
	onState,
	onTaken,
	read,
	revision: first,
	send,
	sent: before = [],
}: {
	/** The mission as the API has it, or a new one nothing is saved of. */
	mission: PlayerMission;
	/** What is not saved yet, to keep in the tab; null when all of it is. */
	onKeep?: (draft: MissionDraft | null) => void;
	onSaved: (own: OwnPlayerMission) => void;
	onState: (state: SaveState) => void;
	/** The mission needs an id of its own; again with each later change. */
	onTaken?: (mission: PlayerMission) => void;
	/** The mission as the API has it now; null when it cannot say. */
	read: () => Promise<OwnPlayerMission | null>;
	/** 0 while the API does not have the mission. */
	revision: number;
	send: (mission: PlayerMission, revision: number) => Promise<SaveAnswer>;
	/** Sent by this tab before, with no answer: the API may have any of them. */
	sent?: PlayerMission[];
}): MissionSaver {
	let revision = first;
	let latest = mission;
	let saved = mission;
	/** Sent, and no answer came: the API may have any of them. */
	let unanswered: PlayerMission[] = [...before];
	/** The version on its way now. */
	let sending: PlayerMission | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let running: Promise<void> | null = null;
	let over = false;
	let stopped = false;
	let taken = false;

	const unsaved = () => latest !== saved || unanswered.length > 0;

	function keep() {
		const sent = sending ? [...unanswered, sending] : unanswered;
		onKeep?.(unsaved() ? { mission: latest, revision, sent } : null);
	}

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
		sending = sent;
		keep();
		onState({ kind: "saving" });
		let answer = await send(sent, revision);
		if (answer.kind === "changed") {
			answer = await afterLostSave(answer, sent);
		}
		sending = null;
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
			case "taken":
				over = true;
				taken = true;
				onState({ kind: "refused", message: answer.message, over });
				onKeep?.(null);
				onTaken?.(latest);
				return;
			default:
				over = answer.over;
				onState({ kind: "refused", message: answer.message, over });
				if (latest !== sent && !over) {
					goOn();
				}
		}
		keep();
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

	function adopt(own: OwnPlayerMission): boolean {
		if (running || unsaved() || own.revision <= revision) {
			return false;
		}
		({ mission: latest, revision } = own);
		saved = latest;
		onSaved(own);
		return true;
	}

	return {
		adopt,
		atRisk() {
			if (!unsaved()) {
				return false;
			}
			// What waits for its pause is sent as the page goes away. What waits
			// for the answer to an older save is not.
			return sending
				? latest !== sending || unanswered.length > 0
				: timer === null || unanswered.length > 0;
		},
		async catchUp() {
			if (!(await flush())) {
				return "unsaved";
			}
			const own = await read();
			if (!own || stopped) {
				return "newest";
			}
			if (adopt(own)) {
				return own;
			}
			// Sharing it, or staff taking its page down, makes no new version.
			if (!(running || unsaved()) && own.revision === revision) {
				onSaved(own);
			}
			return "newest";
		},
		edit(next) {
			latest = next;
			if (taken) {
				onTaken?.(next);
			}
			if (over) {
				return;
			}
			keep();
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
