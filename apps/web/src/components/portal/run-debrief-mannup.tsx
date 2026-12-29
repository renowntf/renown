"use client";

// The squad's loot, as TF2's Mann Up victory screen (Tour of Duty): a tab
// for each merc along the top, the merc standing on the left with the
// progress bar under it, and the loot on the right in rows of six, behind the
// ticket the run punched. Every slot starts as one of TF2's dynamite prize
// crates and bursts as in the game (tf_hud_mann_vs_machine_victory.cpp):
//
// - common: a comic word at 0.1 s, the crate smashes at 0.3 s;
// - rare: the fuse burns from 0.1 s, the crate bursts in gold at 2 s;
// - ultra rare: comic words and a sparkler from 0.3 s, the crate bursts at
//   3.3 s and the item stays in god rays.
//
// The tabs follow the reveal; a click on one shows that merc until the next
// merc's loot starts. Sounds and art are the game's own (assets/README.md).
// One merc's side and loot rows are in run-debrief-mannup-merc.tsx, a crate
// slot in run-debrief-mannup-slot.tsx.

import type { DebriefMerc, RunDebrief } from "@renown/game-data";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

import { sentenceCase } from "@/lib/sentence-case";

import { ClassMark } from "../class-mark";
import { type ClassTeam, classPicture } from "../class-mark-rules";
import { createLootFx, type LootFx } from "./mannup-fx";
import { type Group, MercLoot } from "./run-debrief-mannup-merc";
import { LootFxContext } from "./run-debrief-mannup-slot";
import type { Step } from "./run-debrief-reveal";

function groupsOf(expedition: boolean, rolls: number): readonly Group[] {
	return [
		{
			label: expedition ? "Expedition loot" : "Mission loot",
			note: null,
			source: "run",
			ticket: "ticket-ripped",
		},
		{
			label: "Squad surplus",
			note:
				rolls > 0
					? `${rolls} bonus ${rolls === 1 ? "roll" : "rolls"} from objectives`
					: null,
			source: "goal",
			ticket: "surplus-ripped",
		},
		{
			label: "Completion bonus",
			note: null,
			source: "completion",
			ticket: "ticket",
		},
	];
}

/** Which merc the reveal is on, or null between mercs. */
function mercOf(step: Step | null): number | null {
	if (!step) {
		return null;
	}
	if (step.kind === "merc" || step.kind === "drop" || step.kind === "total") {
		return step.merc;
	}
	return null;
}

export function MannUpLoot({
	done,
	expedition,
	isShown,
	latest,
	order,
	pass,
	rolls,
	team = "red",
}: {
	done: boolean;
	expedition: boolean;
	isShown: (step: Step) => boolean;
	latest: Step | null;
	order: readonly DebriefMerc[];
	pass: RunDebrief["pass"];
	rolls: number;
	/** The colour the squad wore. */
	team?: ClassTeam;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [fx, setFx] = useState<LootFx | null>(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		const made = createLootFx(canvas);
		setFx(made);
		return () => made?.dispose();
	}, []);

	const readerIndex = Math.max(
		0,
		order.findIndex((entry) => entry.you)
	);
	// The reveal's merc: the one playing, else the last one it reached; once
	// it ends, the reader.
	let reached = 0;
	order.forEach((_, index) => {
		if (isShown({ kind: "merc", merc: index })) {
			reached = index;
		}
	});
	const auto = done ? readerIndex : (mercOf(latest) ?? reached);
	// A merc picked by hand holds until the reveal moves to the next merc.
	const [picked, setPicked] = useState<{ during: number; tab: number } | null>(
		null
	);
	const active = picked && picked.during === auto ? picked.tab : auto;
	const pick = useCallback(
		(tab: number) => setPicked({ during: auto, tab }),
		[auto]
	);
	const merc = order[active];
	const groups = groupsOf(expedition, rolls);

	return (
		<LootFxContext.Provider value={fx}>
			<section aria-labelledby="mu-title" className="mu" data-done={done}>
				<h2 className="mu__title" id="mu-title">
					Squad loot
				</h2>
				<div className="mu__tabs" role="tablist">
					{order.map((entry, index) => (
						<MercTab
							active={index === active}
							done={isShown({ kind: "total", merc: index })}
							entry={entry}
							index={index}
							key={entry.playerId}
							onPick={pick}
							started={isShown({ kind: "merc", merc: index })}
							team={team}
						/>
					))}
				</div>
				{merc ? (
					<MercLoot
						groups={groups}
						isShown={isShown}
						key={merc.playerId}
						latest={latest}
						merc={merc}
						mercIndex={active}
						pass={merc.you ? pass : null}
					/>
				) : null}
				<canvas className="mu__fx" ref={canvasRef} />
			</section>
		</LootFxContext.Provider>
	);
}

/** One merc's tab: their avatar, else their class, else an initial. */
function MercTab({
	active,
	done,
	entry,
	index,
	onPick,
	started,
	team,
}: {
	active: boolean;
	done: boolean;
	entry: DebriefMerc;
	index: number;
	onPick: (tab: number) => void;
	started: boolean;
	team: ClassTeam;
}) {
	const click = useCallback(() => onPick(index), [onPick, index]);
	// The class shown in the avatar's place is in the tab's name too.
	const classId =
		!entry.avatarUrl && entry.classId && classPicture(entry.classId, 34)
			? entry.classId
			: null;
	const label = [
		entry.displayName,
		entry.you ? "you" : null,
		classId ? sentenceCase(classId) : null,
	];
	return (
		<button
			aria-controls="mu-panel"
			aria-label={label.filter(Boolean).join(", ")}
			aria-selected={active}
			className="mu-tab"
			data-done={done}
			data-sound="tab"
			data-started={started}
			data-you={entry.you}
			onClick={click}
			role="tab"
			type="button"
		>
			{entry.avatarUrl ? (
				<Image
					alt=""
					height={40}
					src={entry.avatarUrl}
					unoptimized
					width={40}
				/>
			) : null}
			{classId ? (
				<ClassMark classId={classId} named seat="tile" size={34} team={team} />
			) : null}
			{entry.avatarUrl || classId ? null : (
				<b>{entry.displayName.charAt(0)}</b>
			)}
		</button>
	);
}
