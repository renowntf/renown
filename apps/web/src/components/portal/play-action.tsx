"use client";

// The direct Play button: joins a server the API reports for the playlist,
// or says why it cannot (none running, all full, offline). In the portal the
// lobby queue (lobby-queue-context.tsx) can stand in: a ticket the player
// holds outranks everything, and with no open slot, or with mercs waiting,
// Play goes through the queue so nobody walks into a held slot.

import type {
	ActivityServer,
	PlaylistId,
	PlaylistState,
} from "@renown/game-data";

import { HostServerButton } from "../host-server-button";
import {
	type ActivityStatus,
	joinableServer,
	playlistServers,
	useClockValue,
} from "../playlist-data";
import { hasRoom, lobbyEntry, queueView } from "../queue-view";
import { siteTime } from "../site-clock";
import { useLobbyQueue } from "./lobby-queue-context";
import { TicketAction } from "./ticket-action";

export function PlayAction({
	activity,
	activityStatus,
	connecting,
	onJoin,
	onSelectPlaylist,
	playlists,
	selected,
}: {
	activity: readonly ActivityServer[];
	activityStatus: ActivityStatus;
	connecting: string | null;
	onJoin: (server: ActivityServer) => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	playlists: readonly PlaylistState[];
	selected: PlaylistState;
}) {
	const lobbyQueue = useLobbyQueue();
	const id = selected.playlist.id;
	const servers = playlistServers(activity, id);
	const server = joinableServer(activity, id);
	const queue = lobbyQueue?.queue ?? null;
	const ticket = queue?.ticket ?? null;
	// Only a ticket's held slot counts down: without one the block stays still.
	const now = useClockValue((at) => (ticket ? siteTime(at) : 0));
	// A server with room on paper may be promised to mercs in the queue.
	const lobbyNow = queue ? lobbyEntry(queue.lobby, id) : null;
	const direct =
		Boolean(server?.connectAddress) &&
		!(lobbyNow && (lobbyNow.openSlots <= 0 || lobbyNow.queued > 0));
	const queued =
		lobbyQueue && queue
			? queueView({
					authenticated: lobbyQueue.authenticated,
					hasJoinableServer: direct,
					lobby: queue.lobby,
					now: now ?? 0,
					otherPlaylistLabel: ticket
						? (playlists.find(
								(state) => state.playlist.id === ticket.playlistId
							)?.playlist.label ?? null)
						: null,
					playlistId: id,
					playlistLabel: selected.playlist.label,
					steam: queue.steam,
					ticket,
				})
			: null;
	// Another playlist with room: offered when this one has none, and to a
	// merc who waits, so a full playlist never leaves them stuck (#4).
	const alternative = playlists.find((state) => {
		const other = state.playlist.id;
		if (other === id || (!ticket && (lobbyNow?.openSlots ?? 0) > 0)) {
			return false;
		}
		// The lobby knows the slots promised to mercs in line; the server
		// list does not.
		return hasRoom(
			queue ? lobbyEntry(queue.lobby, other) : null,
			Boolean(joinableServer(activity, other))
		);
	});
	const ticketAction =
		queue && queued ? (
			<TicketAction
				alternative={
					alternative
						? {
								label: alternative.playlist.label,
								onSelect: () => onSelectPlaylist(alternative.playlist.id),
							}
						: null
				}
				match={ticket?.match ?? null}
				onJoin={() => void queue.join(id)}
				onLeave={() => void queue.leave()}
				pending={queue.pending}
				view={queued}
			/>
		) : null;
	// A ticket outranks everything else: the player is already waiting.
	if (queued && queued.state !== "none" && queued.state !== "find") {
		return ticketAction;
	}
	if (activityStatus === "loading" && activity.length === 0) {
		return (
			<div className="pl-go" data-testid="play-action">
				<button className="rn-btn rn-btn--xl" disabled type="button">
					Play
				</button>
			</div>
		);
	}
	if (direct && server?.connectAddress) {
		const isConnecting = connecting === server.id;
		return (
			<div className="pl-go" data-testid="play-action">
				<button
					className="rn-btn rn-btn--go rn-btn--xl"
					data-testid="play-button"
					onClick={() => onJoin(server)}
					type="button"
				>
					{isConnecting ? "Launching" : "Play"}
					<small>
						{server.players} of {server.maxPlayers} mercs playing
					</small>
				</button>
				{isConnecting ? (
					<p>
						{`Nothing opened? Start Steam, or type "connect ${server.connectAddress}" in the TF2 console.`}
					</p>
				) : null}
			</div>
		);
	}
	if (queued?.state === "find") {
		return ticketAction;
	}
	const full = servers.length > 0;
	const unreachable = activityStatus === "error" && activity.length === 0;
	let headline = "No server on this playlist right now";

	if (activityStatus === "offline") {
		headline = "You are offline";
	} else if (unreachable) {
		headline = "Server list unreachable";
	} else if (full) {
		headline = `Every ${selected.playlist.label} server is full`;
	}
	return (
		<div className="pl-go" data-testid="play-action">
			<button
				className="rn-btn rn-btn--xl"
				data-testid="play-button"
				disabled
				type="button"
			>
				Play
				<small>{headline}</small>
			</button>

			{alternative ? (
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => onSelectPlaylist(alternative.playlist.id)}
					type="button"
				>
					{alternative.playlist.label} has open slots
				</button>
			) : null}
			<HostServerButton />
		</div>
	);
}
