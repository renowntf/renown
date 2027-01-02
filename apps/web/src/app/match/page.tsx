"use client";

import { env } from "@renown/env/web";
import type {
	CanteenUse,
	HeadCountMerc,
	MatchSquadMerc,
	PortalSnapshot,
	RunDebrief,
} from "@renown/game-data";
import {
	parseCanteenUse,
	parseHeadCount,
	parseMatchSquad,
	parseRunDebrief,
} from "@renown/game-data";
import Link from "next/link";
import { useEffect, useState } from "react";
import { readMatchReport } from "@/components/portal/match-report";
import { MatchResultPanel } from "@/components/portal/match-result";
import { PostMatchQueue } from "@/components/portal/post-match-queue";
import { RunDebriefView } from "@/components/portal/run-debrief";
import { DebriefHeads } from "@/components/portal/run-debrief-heads";
import { RunDebriefWait } from "@/components/portal/run-debrief-wait";
import { SoloFrame } from "@/components/portal/solo-frame";
import { matchLineup } from "@/components/squad/lineup-data";
import { SquadLineup } from "@/components/squad/squad-lineup";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { XpromoCard } from "@/components/xpromo";

type MatchPayload = {
	/** The bots' canteens of the run; none from an older API or game server. */
	botCanteens?: CanteenUse;
	/** The end screen. Absent from a server older than the debrief. */
	debrief: RunDebrief | null;
	/** The robot heads each merc banked from the run, when the report has no
	 * debrief. Null when nobody picked up a head, or from an older API. */
	headCount: { squad: readonly HeadCountMerc[] } | null;
	run: PortalSnapshot["recentRuns"][number];
	/** Who played the run, as which class. Empty from an older API. */
	squad: readonly MatchSquadMerc[];
	stats: PortalSnapshot["defaultStats"];
};

/** Why there is no report, in the merc's words. */
const NO_REPORT = {
	failed: "The report did not load. Check your connection and try again.",
	link: "This link is missing its run number.",
	missing:
		"There is no report of this run for you. If the run has just ended, try again in a moment.",
	"sign-in": "Sign in with Steam to read this report.",
	steam:
		"Runs are kept with your Steam account. Connect Steam to read this report.",
} as const;

export default function MatchPage() {
	const [payload, setPayload] = useState<MatchPayload | null>(null);
	const [problem, setProblem] = useState<keyof typeof NO_REPORT | null>(null);
	/** Counts the presses of Try again: each one reads the report anew. */
	const [turn, setTurn] = useState(0);
	/** The run on screen, from the link (the API's own run number). */
	const [shownRunId, setShownRunId] = useState<string | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads the report again.
	useEffect(() => {
		const runId = new URLSearchParams(window.location.search).get("runId");
		if (!runId) {
			setProblem("link");
			return;
		}
		setShownRunId(runId);
		const controller = new AbortController();
		const url = `${new URL("/api/renown/match", env.NEXT_PUBLIC_SERVER_URL ?? window.location.origin)}?runId=${encodeURIComponent(runId)}`;
		void readMatchReport(url, controller.signal).then((report) => {
			if (!report) {
				return;
			}
			if (report.kind !== "ready") {
				setProblem(report.kind);
				return;
			}
			const answer = report.answer as Omit<
				MatchPayload,
				"botCanteens" | "debrief" | "headCount" | "squad"
			> & {
				botCanteens?: unknown;
				debrief?: unknown;
				headCount?: unknown;
				squad?: unknown;
			};
			setPayload({
				...answer,
				botCanteens: parseCanteenUse(answer.botCanteens),
				debrief: parseRunDebrief(answer.debrief),
				headCount: parseHeadCount(answer.headCount),
				squad: parseMatchSquad(answer.squad),
			});
		});
		return () => controller.abort();
	}, [turn]);

	return (
		<SoloFrame kicker="Run report" testId="match-motd">
			{payload?.debrief ? (
				<RunDebriefView
					bots={payload.botCanteens}
					debrief={payload.debrief}
					mates={payload.squad}
					run={payload.run}
					runId={shownRunId}
				/>
			) : payload ? (
				<>
					{/* The squad in their class models, over the plain report. */}
					{payload.squad.length > 0 ? (
						<SquadLineup
							caption="The squad"
							celebrate={
								payload.run.completed || payload.run.squadCompleted === true
							}
							label="The squad that played this run"
							mercs={matchLineup(payload.squad)}
							variant="debrief"
						/>
					) : null}
					<MatchResultPanel
						bots={payload.botCanteens}
						runOverride={payload.run}
						snapshot={{ defaultStats: payload.stats, recentRuns: [] }}
						squad={payload.squad}
						statsOverride={payload.stats}
					/>
					{/* The robot heads the squad picked up, at the foot. */}
					{payload.headCount ? (
						<div className="rn-paper db-sheet">
							<DebriefHeads
								reader={
									payload.headCount.squad.find((merc) => merc.you) ?? null
								}
								shown
								squad={payload.headCount.squad}
							/>
						</div>
					) : null}
				</>
			) : problem ? (
				<section className="rn-paper rn-form">
					<p className="rn-eyebrow">Run report</p>
					<h1>No report</h1>
					<p>{NO_REPORT[problem]}</p>
					{/* A report behind sign-in gets the sign-in button. */}
					{problem === "sign-in" ? (
						<SteamSignInButton run={shownRunId ?? undefined} />
					) : null}
					{problem === "steam" ? (
						<SteamSignInButton label="Connect Steam" link />
					) : null}
					{problem === "failed" || problem === "missing" ? (
						<button
							className="rn-btn"
							onClick={() => {
								setProblem(null);
								setTurn(turn + 1);
							}}
							type="button"
						>
							Try again
						</button>
					) : null}
					<Link className="rn-btn rn-btn--go" href="/">
						Back to Play
					</Link>
				</section>
			) : (
				<RunDebriefWait />
			)}
			{/* After the run: auto-queue, Queue again, Continue with this lobby. */}
			{payload ? (
				<PostMatchQueue enabled runId={shownRunId} variant="end" />
			) : null}
			{/* Alchemy, quietly, once the report is on screen. */}
			{payload ? <XpromoCard surface="renown-run-report" /> : null}
		</SoloFrame>
	);
}
