// Work on a mission that is not saved yet, kept in this tab: a refresh, Back
// or a closed editor while a save is slow or fails does not lose it. The next
// time the mission opens here, the editor goes on from it.

import {
	type OwnPlayerMission,
	type PlayerMission,
	readPlayerMission,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import {
	accountDraftNames,
	readAccountDraft,
	saveAccountDraft,
} from "@/lib/tab-draft";

const DRAFT_NAME = "rn-mission-draft:";

export interface MissionDraft {
	mission: PlayerMission;
	/** The save it goes on from; 0 when nothing was saved yet. */
	revision: number;
	/** Sent, and no answer came yet: the API may have any of them. */
	sent: PlayerMission[];
}

/** Whether `stored` is `typed` as the API keeps it, blocked words as ***. */
function isMasked(stored: string, typed: string): boolean {
	const letters = Array.from(typed);
	const kept = Array.from(stored);
	return (
		kept.length === letters.length &&
		kept.every((letter, at) => letter === "*" || letter === letters[at])
	);
}

const wordless = (mission: PlayerMission) =>
	JSON.stringify({ ...mission, description: "", title: "" });

/** Whether the API's copy is what was sent: it trims and cleans the text,
 * and masks blocked words. Both are read, so their fields are in one order. */
export function isSent(stored: PlayerMission, sent: PlayerMission): boolean {
	const has = readPlayerMission(stored);
	const read = readPlayerMission(sent);
	return (
		"value" in has &&
		"value" in read &&
		wordless(has.value) === wordless(read.value) &&
		isMasked(has.value.title, read.value.title) &&
		isMasked(has.value.description, read.value.description)
	);
}

/** Whether the API masked a word of this text, so its page and its file say
 * something else than the box. */
export function hasMaskedWord(
	field: "description" | "title",
	typed: PlayerMission,
	stored: PlayerMission | undefined
): boolean {
	const read = readPlayerMission(typed);
	return (
		stored !== undefined &&
		"value" in read &&
		stored[field] !== read.value[field] &&
		isMasked(stored[field], read.value[field])
	);
}

/** What was kept, or null when it is nothing this editor can go on from. */
export function parseDraft(text: string): MissionDraft | null {
	let kept: unknown;
	try {
		kept = JSON.parse(text);
	} catch {
		return null;
	}
	if (!(isRecord(kept) && Array.isArray(kept.sent))) {
		return null;
	}
	const { revision } = kept;
	const [mission, ...sent] = [kept.mission, ...kept.sent].map((entry) => {
		const read = readPlayerMission(entry);
		return "value" in read ? read.value : null;
	});
	return mission && typeof revision === "number"
		? { mission, revision, sent: sent.filter((entry) => entry !== null) }
		: null;
}

/**
 * What the editor opens with: the draft on the save it goes on from, "stored"
 * when the API has all of it, or "changed" when the mission is newer than the
 * draft, from another tab. `stored` is null when the API has no such mission.
 */
export function openDraft(
	draft: MissionDraft | null,
	stored: OwnPlayerMission | null
): MissionDraft | "changed" | "stored" {
	if (!draft || (stored && isSent(stored.mission, draft.mission))) {
		return "stored";
	}
	const goesOn = stored
		? stored.revision === draft.revision ||
			draft.sent.some((sent) => isSent(stored.mission, sent))
		: draft.revision === 0;
	return goesOn
		? {
				mission: draft.mission,
				revision: stored?.revision ?? 0,
				// An editor that is still closing may be sending it right now.
				sent: [...draft.sent, draft.mission],
			}
		: "changed";
}

export interface DraftKeeper {
	/** Keeps the draft; null takes it away. */
	keep: (draft: MissionDraft | null) => void;
	/** Whether a draft of this editor is in the tab. */
	kept: () => boolean;
	read: () => MissionDraft | null;
}

/** The draft of one mission and one account in this tab. An editor that is
 * closing leaves the draft of the next one alone. */
export function draftKeeper(id: string, userId: string | null): DraftKeeper {
	const name = `${DRAFT_NAME}${id}`;
	let mine = "";
	const stored = () => (userId ? readAccountDraft(name, userId) : "");
	return {
		keep(draft) {
			if (!userId || (mine && stored() !== mine)) {
				return;
			}
			const next = draft ? JSON.stringify(draft) : "";
			if (next !== mine) {
				saveAccountDraft(name, userId, next);
				mine = next;
			}
		},
		kept: () => mine !== "" && stored() === mine,
		read() {
			mine = stored();
			return parseDraft(mine);
		},
	};
}

/** The missions this tab has newer than the API, as their editor opens them:
 * a new one that never got there is in no list of the API. */
export function unsavedMissions(
	userId: string | null,
	stored: readonly OwnPlayerMission[]
): { id: string; mission: PlayerMission }[] {
	if (!userId) {
		return [];
	}
	return accountDraftNames(DRAFT_NAME, userId).flatMap((name) => {
		const id = name.slice(DRAFT_NAME.length);
		const draft = openDraft(
			parseDraft(readAccountDraft(name, userId)),
			stored.find((own) => own.id === id) ?? null
		);
		return typeof draft === "string" ? [] : [{ id, mission: draft.mission }];
	});
}
