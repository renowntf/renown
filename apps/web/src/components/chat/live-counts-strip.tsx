"use client";

// The live counts strip (chat.css): how many mercs queue, play and have the
// chat open, as the API reports them now (use-live-counts.ts). Shown in the
// status strip and on top of the chat panel.

import type { LiveCounts } from "@renown/game-data";

import { liveCountChips } from "./chat-view";

export function LiveCountsStrip({ counts }: { counts: LiveCounts | null }) {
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
		</ul>
	);
}
