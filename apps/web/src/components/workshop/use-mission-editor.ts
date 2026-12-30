"use client";

// One mission open in the editor: read once, saved by itself after each
// change (mission-saver.ts), and saved a last time when the page goes away.
// An id nobody has used yet opens as a new mission; the first change makes it.

import {
	newPlayerMission,
	type OwnPlayerMission,
	type PlayerMission,
} from "@renown/game-data";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { missionEditHref, newMissionId } from "@/lib/workshop-links";

import { draftKeeper, openDraft } from "./mission-draft";
import {
	type MissionSaver,
	missionSaver,
	type SaveState,
} from "./mission-saver";
import {
	type Changed,
	listAfter,
	loadOwnMission,
	saveMission,
	shareMission,
} from "./workshop-api";

export type EditorPhase = "failed" | "loading" | "ready" | "signed-out";

export interface MissionEditorState {
	/** Changes the mission; it saves by itself. */
	edit: (change: (mission: PlayerMission) => PlayerMission) => void;
	/** Saves now; true when nothing on the screen is unsaved. */
	flush: () => Promise<boolean>;
	/** The mission is deleted: nothing of it is saved or kept any more. */
	forget: () => void;
	mission: PlayerMission;
	/** The API's last answer; null while nothing is saved yet. */
	own: OwnPlayerMission | null;
	phase: EditorPhase;
	reload: () => void;
	save: SaveState;
	/** Shares the mission as it is on the screen, or takes its page away. */
	share: (shared: boolean) => Promise<Changed>;
}

/** Whose tab this is; null when the API cannot say. */
async function accountId(): Promise<string | null> {
	const { data } = await authClient.getSession();
	return data?.user.id ?? null;
}

export function useMissionEditor(id: string): MissionEditorState {
	const [phase, setPhase] = useState<EditorPhase>("loading");
	const [mission, setMission] = useState<PlayerMission>(newPlayerMission);
	const [own, setOwn] = useState<OwnPlayerMission | null>(null);
	const [save, setSave] = useState<SaveState>({ kind: "idle" });
	const [tries, setTries] = useState(0);
	const current = useRef(mission);
	const saver = useRef<MissionSaver | null>(null);
	const forgotten = useRef<() => void>(() => undefined);
	const { replace } = useRouter();

	// biome-ignore lint/correctness/useExhaustiveDependencies: tries reads the mission again
	useEffect(() => {
		let gone = false;
		let keeper = draftKeeper(id, null);
		setPhase("loading");
		setSave({ kind: "idle" });
		Promise.all([loadOwnMission(id), accountId().catch(() => null)]).then(
			([answer, userId]) => {
				if (gone) {
					return;
				}
				if (answer.kind === "failed" || answer.kind === "signed-out") {
					setPhase(answer.kind);
					return;
				}
				const stored = answer.kind === "loaded" ? answer.value : null;
				const mine = draftKeeper(id, userId);
				keeper = mine;
				const draft = openDraft(mine.read(), stored);
				const kept = typeof draft === "string" ? null : draft;
				if (!kept) {
					mine.keep(null);
				}
				if (draft === "changed") {
					toast.error(
						"The mission was changed somewhere else, so your last change here is gone."
					);
				}
				const saved = stored?.mission ?? newPlayerMission();
				const opened = kept?.mission ?? saved;
				current.current = opened;
				let ownId = "";
				const editing = missionSaver({
					mission: saved,
					onKeep: mine.keep,
					onSaved: setOwn,
					onState: setSave,
					onTaken: (made) => {
						const moved = ownId === "";
						ownId ||= newMissionId();
						draftKeeper(ownId, userId).keep({
							mission: made,
							revision: 0,
							sent: [],
						});
						if (moved) {
							toast("This is a new mission of your own now.");
							replace(missionEditHref(ownId) as Route);
						}
					},
					read: async () => {
						const now = await loadOwnMission(id);
						return now.kind === "loaded" ? now.value : null;
					},
					revision: stored?.revision ?? 0,
					send: (next, revision) => saveMission(id, next, revision),
					sent: kept?.sent,
				});
				saver.current = editing;
				forgotten.current = () => {
					saver.current = null;
					mine.keep(null);
				};
				setMission(opened);
				setOwn(stored);
				setPhase("ready");
				if (kept) {
					editing.edit(kept.mission);
				}
			}
		);
		// Away from the tab, and back in it: from signing in again, perhaps.
		const saveNow = async () => {
			const open = saver.current;
			if (!((await open?.flush()) && document.visibilityState === "visible")) {
				return;
			}
			// Another tab may have a newer version by now.
			const now = await loadOwnMission(id);
			if (gone || now.kind !== "loaded" || !open?.adopt(now.value)) {
				return;
			}
			current.current = now.value.mission;
			setMission(now.value.mission);
		};
		document.addEventListener("visibilitychange", saveNow);
		return () => {
			gone = true;
			document.removeEventListener("visibilitychange", saveNow);
			const left = saver.current;
			saver.current = null;
			if (left) {
				listAfter(
					left.stop().then((saved) => {
						if (!saved) {
							toast.error(
								keeper.kept()
									? "Your last change to the mission did not save. Open it again in this tab to go on."
									: "Your last change to the mission did not save."
							);
						}
					})
				);
			}
		};
	}, [id, tries]);

	// Closing the tab now may lose work: the browser asks first.
	const unsafe = save.kind !== "idle" && save.kind !== "saved";
	useEffect(() => {
		if (!unsafe) {
			return;
		}
		const warn = (event: BeforeUnloadEvent) => {
			if (saver.current?.atRisk()) {
				event.preventDefault();
			}
		};
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [unsafe]);

	const edit = useCallback(
		(change: (mission: PlayerMission) => PlayerMission) => {
			const next = change(current.current);
			if (next !== current.current) {
				current.current = next;
				setMission(next);
				saver.current?.edit(next);
			}
		},
		[]
	);

	const flush = useCallback(
		async () => (await saver.current?.flush()) ?? false,
		[]
	);

	const share = useCallback(
		async (shared: boolean): Promise<Changed> => {
			if (shared && !(await flush())) {
				return { problem: "The last change is not saved yet. Try again." };
			}
			const answer = await shareMission(
				id,
				shared ? (saver.current?.revision() ?? 0) : null
			);
			if ("own" in answer) {
				setOwn(answer.own);
			}
			return answer;
		},
		[flush, id]
	);

	const forget = useCallback(() => forgotten.current(), []);

	const reload = useCallback(() => setTries((count) => count + 1), []);

	return { edit, flush, forget, mission, own, phase, reload, save, share };
}
