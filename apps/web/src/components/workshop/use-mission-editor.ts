"use client";

// One mission open in the editor: read once, saved by itself after each
// change (mission-saver.ts), and saved a last time when the page goes away.
// An id nobody has used yet opens as a new mission; the first change makes it.

import {
	newPlayerMission,
	type OwnPlayerMission,
	type PlayerMission,
} from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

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
	mission: PlayerMission;
	/** The API's last answer; null while nothing is saved yet. */
	own: OwnPlayerMission | null;
	phase: EditorPhase;
	reload: () => void;
	save: SaveState;
	/** Shares the mission as it is on the screen, or takes its page away. */
	share: (shared: boolean) => Promise<Changed>;
}

export function useMissionEditor(id: string): MissionEditorState {
	const [phase, setPhase] = useState<EditorPhase>("loading");
	const [mission, setMission] = useState<PlayerMission>(newPlayerMission);
	const [own, setOwn] = useState<OwnPlayerMission | null>(null);
	const [save, setSave] = useState<SaveState>({ kind: "idle" });
	const [tries, setTries] = useState(0);
	const current = useRef(mission);
	const saver = useRef<MissionSaver | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: tries reads the mission again
	useEffect(() => {
		let gone = false;
		setPhase("loading");
		setSave({ kind: "idle" });
		loadOwnMission(id).then((answer) => {
			if (gone) {
				return;
			}
			if (answer.kind === "failed" || answer.kind === "signed-out") {
				setPhase(answer.kind);
				return;
			}
			const stored = answer.kind === "loaded" ? answer.value : null;
			const opened = stored?.mission ?? newPlayerMission();
			current.current = opened;
			saver.current = missionSaver({
				mission: opened,
				onSaved: setOwn,
				onState: setSave,
				read: async () => {
					const now = await loadOwnMission(id);
					return now.kind === "loaded" ? now.value : null;
				},
				revision: stored?.revision ?? 0,
				send: (next, revision) => saveMission(id, next, revision),
			});
			setMission(opened);
			setOwn(stored);
			setPhase("ready");
		});
		// Away from the tab, and back in it: from signing in again, perhaps.
		const saveNow = () => {
			saver.current?.flush();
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
							toast.error("Your last change to the mission did not save.");
						}
					})
				);
			}
		};
	}, [id, tries]);

	// Closing the tab now would lose work: the browser asks first.
	const unsafe = save.kind === "retrying" || save.kind === "refused";
	useEffect(() => {
		if (!unsafe) {
			return;
		}
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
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

	const reload = useCallback(() => setTries((count) => count + 1), []);

	return { edit, flush, mission, own, phase, reload, save, share };
}
