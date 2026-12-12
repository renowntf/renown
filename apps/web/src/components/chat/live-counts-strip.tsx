"use client";

// The live counts strip (chat.css): how many mercs queue, play and have the
// chat open, as the API reports them now (use-live-counts.ts). Shown in the
// status strip and on top of the chat panel. While a public match is on it
// ends with a way to watch it (/live).

import type { LiveCounts } from "@renown/game-data";
import Link from "next/link";

import { useWatchList } from "../use-watch";

import { liveCountChips } from "./chat-view";

export function LiveCountsStrip({ counts }: { counts: LiveCounts | null }) {
	const watch = useWatchList(counts !== null);
	const matches = watch?.matches.length ?? 0;
	if (!counts) {
		return null;
	}
	return (
		<ul
			aria-label="Live on Renown"
			className="ch-counts"
			data-testid="live-counts"
		>
			{liveCountChips(counts).map((chip) => (
				<li
					data-count={chip.id}
					data-live={chip.value > 0 ? "true" : undefined}
					key={chip.id}
					title={chip.title}
				>
					<b data-testid={`live-count-${chip.id}`}>{chip.value}</b>
					<span>{chip.label}</span>
				</li>
			))}
			{matches > 0 ? (
				<li className="ch-counts__watch" data-count="watch">
					<Link data-testid="live-counts-watch" href="/live">
						{matches === 1 ? "Watch 1 match" : `Watch ${matches} matches`}
					</Link>
				</li>
			) : null}
		</ul>
	);
}
