"use client";

// The queue and the live match: a slim bar under the screen's top line that
// says where the player stands and leads back to Play, or to the live match
// page (/live) while a match is on. The match bar stays on every screen,
// the lobby too, until the match ends; the queue bar shows on every screen
// but the lobby, whose order sheet already holds the queue. It reads the
// party, the lobby ticket and the live match the portal already holds
// (renown-portal.tsx), so it asks the API for nothing of its own. The match
// bar also opens the match's full scoreboard (portal/live-scoreboard.tsx).
// Words: queue-bar-view.ts. Look: styles/shell/queue-bar.css.

import {
	aotMissionSide,
	findMapById,
	type LiveMatch,
	type PlaylistState,
} from "@renown/game-data";

import { findPickEntry, pickGroups } from "../mission-pick";
import { useClock } from "../playlist-data";
import { AotTags } from "../portal/aot-tags";
import { ScoreboardButton } from "../portal/live-scoreboard";
import { leadsParty } from "../portal/party-ready";
import { siteTime } from "../site-clock";
import type { PartyState } from "../use-party";
import type { QueueHandle } from "../use-queue";
import { queueBarView } from "./queue-bar-view";

import "../../styles/shell/queue-bar.css";

interface QueueStatusBarProps {
	live: LiveMatch | null;
	/** Back to Play, the lobby. */
	onBack: () => void;
	/** Opens the live match page. */
	onOpenLive: () => void;
	party: PartyState;
	playlists: readonly PlaylistState[];
	queue: QueueHandle;
	/** Which bars to show: "live" only the match bar (the lobby and the
	 * live page itself leave the queue to the order sheet), "all" both. */
	show: "all" | "live";
}

export function QueueStatusBar({
	live,
	onBack,
	onOpenLive,
	party,
	playlists,
	queue,
	show,
}: QueueStatusBarProps) {
	// The portal's one clock, null until the page is hydrated.
	const now = useClock();
	if (now === null) {
		return null;
	}
	const partyQueue = party.status?.queue ?? null;
	const ticket = queue.ticket;
	const missionId = partyQueue?.match?.entryId ?? null;
	const missionEntry = missionId
		? findPickEntry(pickGroups(playlists), missionId)
		: null;
	const view = queueBarView({
		live,
		liveMapLabel: live ? (findMapById(live.mapId)?.label ?? null) : null,
		missionTitle: missionEntry?.title ?? null,
		now: siteTime(now),
		party: partyQueue,
		partyAt: party.status?.generatedAt ?? null,
		partyLead: party.status ? leadsParty(party.status) : false,
		ticket,
		ticketPlaylist: ticket
			? (playlists.find((state) => state.playlist.id === ticket.playlistId)
					?.playlist.label ?? null)
			: null,
	});
	if (!view || (show === "live" && view.tone !== "live")) {
		return null;
	}
	const leaving =
		view.cancel === "party" ? party.busy("queue-leave") : queue.pending;
	// The AOT tags while the bar names the mission: the match, or the
	// mission the queue found.
	let aotSide = missionEntry?.aotSide ?? null;
	if (view.tone === "live") {
		aotSide = live ? aotMissionSide(live) : null;
	} else if (!(missionEntry && view.detail.includes(missionEntry.title))) {
		aotSide = null;
	}
	function open() {
		if (view?.tone === "live") {
			onOpenLive();
		} else {
			onBack();
		}
	}
	function cancel() {
		if (view?.cancel === "party") {
			void party.cancelQueue();
		} else if (view?.cancel === "ticket") {
			void queue.leave();
		}
	}
	return (
		<div
			className="rn-qbar"
			data-testid="queue-status-bar"
			data-tone={view.tone}
		>
			<button
				className="rn-qbar__go"
				data-testid="queue-status-open"
				onClick={open}
				type="button"
			>
				<span aria-hidden="true" className="rn-qbar__lamp" />
				<span className="rn-qbar__text">
					<b>
						{view.title}
						{view.clock ? (
							<span className="rn-qbar__clock">
								{" "}
								{view.clock}
								<span className="sr-only"> {view.clockLabel}</span>
							</span>
						) : null}
					</b>
					{view.detail ? <small>{view.detail}</small> : null}
				</span>
				<AotTags side={aotSide} size="sm" />
				<span className="rn-qbar__way">{view.go}</span>
			</button>
			{view.cancel ? (
				<button
					className="rn-btn rn-btn--sm rn-btn--red rn-qbar__cancel"
					data-testid="queue-status-cancel"
					disabled={leaving}
					onClick={cancel}
					type="button"
				>
					{leaving ? "Leaving" : view.cancelLabel}
				</button>
			) : null}
			{view.tone === "live" && live ? (
				<ScoreboardButton className="rn-qbar__score" match={live} />
			) : null}
			{/* Read out when the stage changes; the clock stays out of it. */}
			<span className="sr-only" role="status">
				{view.spoken}
			</span>
		</div>
	);
}
