"use client";

// Head count: the robot heads the squad picked up in the run. Your sack tips
// out onto the table, the count ticks up, and each head says whether it went
// into your backpack or past its stack's cap into the melting pot. Beside it, how
// many heads every merc grabbed. The same section closes a plain run report
// (match page) from the API's Head count. Rules: game-data robot-heads.ts.

import type { HeadBanked, HeadCountMerc } from "@renown/game-data";
import {
	HEAD_SIZE_RULES,
	headsTotal,
	robotHeadArt,
	robotHeadKind,
} from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import { sentenceCase } from "@/lib/sentence-case";

import { ClassMark } from "../class-mark";
import { type ClassTeam, classPicture } from "../class-mark-rules";
import { BarAmount } from "../tf-backpack-art";
import { useCountUp } from "./run-debrief-reveal";

import "../../styles/debrief.css";
import "../../styles/heads.css";

/** One head on a round plate tinted by its size, with its count. */
export function HeadPlate({
	count,
	headId,
	index = 0,
	melted = 0,
	size = 64,
}: {
	count: number;
	headId: string;
	index?: number;
	melted?: number;
	size?: number;
}) {
	const kind = robotHeadKind(headId);
	if (!kind) {
		return null;
	}
	return (
		<span
			className="hd-plate"
			data-melted={melted > 0 && melted >= count}
			data-size={kind.size}
			style={{ "--i": index, "--s": `${size}px` } as CSSProperties}
			title={`${kind.label} head`}
		>
			<Image
				alt=""
				height={size}
				src={robotHeadArt(kind)}
				unoptimized
				width={size}
			/>
			{count > 1 ? <i className="hd-plate__count">x{count}</i> : null}
		</span>
	);
}

function meltBars(heads: readonly HeadBanked[]): number {
	return heads.reduce((sum, head) => {
		const kind = robotHeadKind(head.headId);
		return sum + (kind ? head.melted * HEAD_SIZE_RULES[kind.size].meltBars : 0);
	}, 0);
}

export function DebriefHeads({
	reader,
	shown,
	squad,
	team = "red",
}: {
	/** The merc reading the report, if they played the run. */
	reader: HeadCountMerc | null;
	/** Whether the count has been revealed (the debrief's reveal order). */
	shown: boolean;
	/** A debrief's squad, or a plain report's Head count (parseHeadCount). */
	squad: readonly HeadCountMerc[];
	/** The colour the squad wore. */
	team?: ClassTeam;
}) {
	const counts = squad.map((merc) => ({ merc, total: headsTotal(merc.heads) }));
	const best = Math.max(0, ...counts.map((entry) => entry.total));
	const mine = reader?.heads ?? [];
	const total = headsTotal(mine);
	const kept = mine.reduce((sum, head) => sum + head.kept, 0);
	const melted = total - kept;
	const bars = meltBars(mine);
	const ticked = useCountUp(total, shown, 1100);
	if (best === 0) {
		return null;
	}
	return (
		<section
			aria-labelledby="db-heads"
			className="db-heads"
			data-shown={shown}
			data-testid="debrief-heads"
		>
			<div className="db-title">
				<h2 id="db-heads">Head count</h2>
				<p>Robot heads picked up before they faded</p>
			</div>
			<div className="db-heads__body">
				<div className="db-heads__sack">
					<p className="db-heads__big">
						<b>{shown ? ticked : 0}</b>
						<span>
							{total === 1 ? "head" : "heads"}
							<small>in your sack</small>
						</span>
					</p>
					{mine.length > 0 ? (
						<ul aria-label="Your heads" className="db-heads__pile">
							{mine.map((head, index) => {
								const kind = robotHeadKind(head.headId);
								return (
									<li key={head.headId}>
										<HeadPlate
											count={head.count}
											headId={head.headId}
											index={index}
											melted={head.melted}
										/>
										<span className="db-heads__name">
											{kind?.label ?? "Robot"}
										</span>
										{head.melted > 0 ? (
											<small className="db-heads__melt">
												{head.melted === head.count
													? "Stack full, melted"
													: `${head.melted} melted`}
											</small>
										) : null}
									</li>
								);
							})}
						</ul>
					) : (
						<p className="db-heads__none">
							No heads for you this run. The squad got the lot.
						</p>
					)}
					{total > 0 ? (
						<div className="db-heads__bank">
							<p>
								<b>{kept}</b> to your backpack
								{melted > 0 ? (
									<>
										, <b>{melted}</b> past the cap melted into
									</>
								) : null}
							</p>
							{bars > 0 ? (
								<BarAmount amount={bars} className="lk-bars" />
							) : null}
							<Link
								className="rn-btn rn-btn--sm"
								data-sound="panel-open"
								href="/items#heads"
							>
								See them in your backpack
							</Link>
						</div>
					) : null}
				</div>

				<ol aria-label="Heads by merc" className="db-heads__squad">
					{counts
						.toSorted((a, b) => b.total - a.total)
						.map(({ merc, total: theirs }) => {
							const known = merc.classId && classPicture(merc.classId, 28);
							return (
								<li
									data-best={theirs === best}
									data-you={merc.you}
									key={merc.playerId}
									style={
										{
											"--share": `${best ? Math.round((theirs / best) * 100) : 0}%`,
										} as CSSProperties
									}
								>
									{merc.classId && known ? (
										<ClassMark
											classId={merc.classId}
											named={!merc.you}
											size={28}
											team={team}
										/>
									) : (
										<span className="db-heads__noicon" />
									)}
									<span className="db-heads__who">
										{merc.you ? "You" : sentenceCase(merc.classId ?? "Merc")}
										{theirs === best ? <em>Head hunter</em> : null}
									</span>
									<b>{theirs}</b>
								</li>
							);
						})}
				</ol>
			</div>
		</section>
	);
}
