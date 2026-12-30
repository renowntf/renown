"use client";

// The end of the editor: what the mission still needs, the .pop file, its
// own page, and removing it.

import {
	type OwnPlayerMission,
	type PlayerMission,
	playerMissionMissing,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { WORKSHOP_HREF } from "@/lib/site-links";
import { sharedMissionHref } from "@/lib/workshop-links";

import { DownloadButton } from "../download-button";
import { ShareBar } from "../share-bar";
import { PopfileHelp } from "./popfile-help";
import type { MissionEditorState } from "./use-mission-editor";
import { deleteMission, downloadPopfile } from "./workshop-api";

/** What sharing does now, on its button. */
function shareLabel(own: OwnPlayerMission | null, edited: boolean): string {
	if (!own?.shared) {
		return "Share the mission";
	}
	return edited || !own.shared.current
		? "Update its page"
		: "Its page is up to date";
}

function RemoveMission({
	id,
	onRemoved,
}: {
	id: string;
	onRemoved: () => void;
}) {
	const [asking, setAsking] = useState(false);
	const [busy, setBusy] = useState(false);
	async function remove() {
		setBusy(true);
		const problem = await deleteMission(id);
		if (problem) {
			setBusy(false);
			toast.error(problem);
			return;
		}
		onRemoved();
		// A full page load: the editor must not save the mission once more.
		window.location.assign(WORKSHOP_HREF);
	}
	return asking ? (
		<p className="ws-tools" role="alert">
			<span>Delete the mission and its page for good?</span>
			<button
				className="rn-textlink"
				disabled={busy}
				onClick={remove}
				type="button"
			>
				Delete it
			</button>
			<button
				className="rn-textlink"
				onClick={() => setAsking(false)}
				type="button"
			>
				Keep it
			</button>
		</p>
	) : (
		<p className="ws-tools">
			<button
				className="rn-textlink"
				onClick={() => setAsking(true)}
				type="button"
			>
				Delete the mission
			</button>
		</p>
	);
}

export function MissionFinish({
	editor,
	id,
}: {
	editor: MissionEditorState;
	id: string;
}) {
	const { catchUp, forget, mission, own, save, share } = editor;
	const [busy, setBusy] = useState(false);
	const missing = playerMissionMissing(mission);
	const ready = missing.length === 0;
	const edited = save.kind !== "saved" && save.kind !== "idle";

	async function setShared(shared: boolean) {
		setBusy(true);
		const answer = await share(shared);
		setBusy(false);
		if ("problem" in answer) {
			toast.error(answer.problem);
		} else {
			toast.success(shared ? "Your mission is shared." : "The page is gone.");
		}
	}

	return (
		<section aria-label="Finish" className="rn-paper ws-paper">
			<h2>Finish</h2>
			{ready ? null : (
				<ul className="ws-missing">
					{missing.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			)}
			{own?.takenDown ? (
				<p className="ws-warn" role="status">
					Staff took this mission's page down. {own.takenDown.reason} You can
					still change and download it.
				</p>
			) : null}
			{ready ? (
				<div className="ws-actions">
					{own?.takenDown ? null : (
						<button
							className="rn-btn rn-btn--go"
							disabled={busy || (own?.shared?.current === true && !edited)}
							onClick={() => setShared(true)}
							type="button"
						>
							{shareLabel(own, edited)}
						</button>
					)}
					<DownloadButton
						className="rn-btn"
						label="Download .pop"
						onDownload={async (report) => {
							// The file is the API's copy: it must be what is shown here.
							const state = await catchUp();
							if (state === "unsaved") {
								throw new Error("The last change is not saved yet. Try again.");
							}
							if (state === "changed") {
								throw new Error(
									"The mission was changed in another tab. You see the newer one now. Download it again."
								);
							}
							await downloadPopfile({ id, mission, own: true }, report);
						}}
						onError={downloadProblem}
					/>
				</div>
			) : null}
			{own?.shared && !own.takenDown ? (
				<SharedPage
					busy={busy}
					id={id}
					mission={mission}
					onUnshare={() => setShared(false)}
				/>
			) : null}
			<PopfileHelp mission={mission} />
			{own ? <RemoveMission id={id} onRemoved={forget} /> : null}
		</section>
	);
}

export function downloadProblem(error: unknown) {
	toast.error(
		error instanceof Error ? error.message : "The download did not work."
	);
}

function SharedPage({
	busy,
	id,
	mission,
	onUnshare,
}: {
	busy: boolean;
	id: string;
	mission: PlayerMission;
	onUnshare: () => void;
}) {
	const href = sharedMissionHref(id);
	return (
		<div className="ws-shared">
			<p className="ws-tools">
				<Link className="rn-textlink" href={href as Route}>
					Open its page
				</Link>
				<button
					className="rn-textlink"
					disabled={busy}
					onClick={onUnshare}
					type="button"
				>
					Stop sharing
				</button>
			</p>
			<ShareBar
				path={href}
				text={`My Mann vs. Machine mission: ${mission.title}`}
				title={mission.title}
			/>
		</div>
	);
}
