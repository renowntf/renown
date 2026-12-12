"use client";

import { env } from "@renown/env/web";
import type {
	HeadCountMerc,
	MatchSquadMerc,
	PortalSnapshot,
	RunDebrief,
} from "@renown/game-data";
import {
	parseHeadCount,
	parseMatchSquad,
	parseRunDebrief,
} from "@renown/game-data";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MatchResultPanel } from "@/components/portal/match-result";
import { PostMatchQueue } from "@/components/portal/post-match-queue";
import { RunDebriefView } from "@/components/portal/run-debrief";
import { DebriefHeads } from "@/components/portal/run-debrief-heads";
import { SoloFrame } from "@/components/portal/solo-frame";
import { SkelLines } from "@/components/skeleton-bars";
import { matchLineup } from "@/components/squad/lineup-data";
import { SquadLineup } from "@/components/squad/squad-lineup";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { XpromoCard } from "@/components/xpromo";

type MatchPayload = {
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

/** The report on its way: its title and a few lines (skeleton-bars.tsx). */
const REPORT_WAIT = ["60%", "100%", "86%", "40%"] as const;

export default function MatchPage() {
	const [payload, setPayload] = useState<MatchPayload | null>(null);
	const [error, setError] = useState<string | null>(null);
	/** The report is there, but only for a signed-in merc. */
	const [needsSignIn, setNeedsSignIn] = useState(false);
	/** The run on screen, from the link (the API's own run number). */
	const [shownRunId, setShownRunId] = useState<string | null>(null);

	useEffect(() => {
		const runId = new URLSearchParams(window.location.search).get("runId");
		if (!runId) {
			setError("This link is missing its run number.");
			return;
		}
		const safeRunId = runId;
		setShownRunId(runId);
		const controller = new AbortController();
		async function load() {
			try {
				for (let attempt = 0; attempt < 8; attempt++) {
					const response = await fetch(
						`${new URL("/api/renown/match", env.NEXT_PUBLIC_SERVER_URL ?? window.location.origin)}?runId=${encodeURIComponent(safeRunId)}`,
						{ credentials: "include", signal: controller.signal }
					);
					if (response.ok) {
						const answer = (await response.json()) as Omit<
							MatchPayload,
							"debrief" | "headCount" | "squad"
						> & { debrief?: unknown; headCount?: unknown; squad?: unknown };
						setPayload({
							...answer,
							debrief: parseRunDebrief(answer.debrief),
							headCount: parseHeadCount(answer.headCount),
							squad: parseMatchSquad(answer.squad),
						});
						return;
					}
					if (response.status === 401) {
						setNeedsSignIn(true);
					}
					if (response.status !== 404 || attempt === 7) {
						throw new Error(
							response.status === 401
								? "Sign in with Steam to read this report."
								: "This run report is not available."
						);
					}
					await new Promise((resolve) => setTimeout(resolve, 500));
				}
			} catch (loadError) {
				if (loadError instanceof Error && loadError.name === "AbortError") {
					return;
				}
				setError(
					loadError instanceof Error
						? loadError.message
						: "This run report is not available."
				);
			}
		}
		void load();
		return () => controller.abort();
	}, []);

	return (
		<SoloFrame kicker="Run report" testId="match-motd">
			{payload?.debrief ? (
				<RunDebriefView
					debrief={payload.debrief}
					run={payload.run}
					runId={shownRunId}
				/>
			) : payload ? (
				<>
					{/* The squad in their class models, over the plain report. */}
					{payload.squad.length > 0 ? (
						<SquadLineup
							caption="The squad"
							celebrate={payload.run.completed}
							label="The squad that played this run"
							mercs={matchLineup(payload.squad)}
							variant="debrief"
						/>
					) : null}
					<MatchResultPanel
						runOverride={payload.run}
						snapshot={{ defaultStats: payload.stats, recentRuns: [] }}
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
			) : (
				<section className="rn-paper rn-form">
					<p className="rn-eyebrow">Run report</p>
					{error ? (
						<>
							<h1>No report</h1>
							<p>
								{needsSignIn
									? error
									: `${error} Go back to the game and start another run.`}
							</p>
							{/* A report behind sign-in gets the sign-in button. */}
							{needsSignIn ? <SteamSignInButton /> : null}
							<Link className="rn-btn rn-btn--go" href="/">
								Back to Play
							</Link>
						</>
					) : (
						<SkelLines
							height={22}
							label="Fetching the report"
							widths={REPORT_WAIT}
						/>
					)}
				</section>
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
