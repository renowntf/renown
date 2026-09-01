"use client";

import { env } from "@renown/env/web";
import type { PortalSnapshot } from "@renown/game-data";
import { useEffect, useState } from "react";
import { MatchResultPanel } from "@/components/renown-portal";

type MatchPayload = {
	run: PortalSnapshot["recentRuns"][number];
	stats: PortalSnapshot["defaultStats"];
};

export default function MatchPage() {
	const [payload, setPayload] = useState<MatchPayload | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const runId = new URLSearchParams(window.location.search).get("runId");
		if (!runId) {
			setError("This match link is missing its record ID.");
			return;
		}
		const safeRunId = runId;
		const controller = new AbortController();
		async function load() {
			try {
				for (let attempt = 0; attempt < 8; attempt++) {
					const response = await fetch(
						`${new URL("/api/renown/match", env.NEXT_PUBLIC_SERVER_URL ?? window.location.origin)}?runId=${encodeURIComponent(safeRunId)}`,
						{ credentials: "include", signal: controller.signal }
					);
					if (response.ok) {
						setPayload((await response.json()) as MatchPayload);
						return;
					}
					if (response.status !== 404 || attempt === 7) {
						throw new Error(
							response.status === 401
								? "Sign in with Steam to view this match."
								: "This match record is not available."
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
						: "This match record is not available."
				);
			}
		}
		void load();
		return () => controller.abort();
	}, []);

	return (
		<main className="match-motd-shell" data-testid="match-motd">
			<div className="match-motd-shell__brand">RENOWN.TF / MATCH RECORD</div>
			{payload ? (
				<MatchResultPanel
					runOverride={payload.run}
					snapshot={{ defaultStats: payload.stats, recentRuns: [] }}
					statsOverride={payload.stats}
				/>
			) : (
				<section className="match-motd-shell__state">
					<div className="eyebrow">MATCH RECORD</div>
					<h1>{error ?? "Loading match record"}</h1>
					{error ? (
						<p>Return to the main menu and start another operation.</p>
					) : null}
				</section>
			)}
		</main>
	);
}
