"use client";

// The Expeditions card's live servers. An Expedition is a public server like
// any TF2 server: join any time, leave any time. Each line is one server:
// the map, mercs on it out of its cap, your ping and Join now.
//
// Join now on a line opens TF2 on that server at once. A party leader with
// mercs in the party joins through the queue instead: the API seats the
// whole party on the best server with room (lowest worst ping), and every
// member gets the same link as a notification card. With no server up or no
// room, Join now asks for one: a sleeping server wakes ("Starting server",
// with its progress in the queue box below), and TF2 opens once it is up
// (expedition-launch.ts: this card is gone by then). While the party is in the
// queue the lines' Join now rests: the queue seats them all together.
// A server with a public match on also offers Watch (/live/<serverId>).

import type { ActivityServer, PlaylistState } from "@renown/game-data";
import {
	aotMissionSide,
	type ExpeditionServerView,
	expeditionServerViews,
	findMapById,
	watchMatchPath,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import { isPartyLeader, partyMembers } from "../party-view";
import { SkelBar } from "../skeleton-bars";
import type { PartyState } from "../use-party";
import { useWatchList } from "../use-watch";
import { AotTags } from "./aot-tags";
import { promiseLaunch } from "./expedition-launch";
import { MapLink } from "./map-link";
import { ServerPing } from "./region-ping";

import "../../styles/expedition-servers.css";

/** Why a party's Join now rests on the lines, or null when it works. */
function restReason(party: PartyState | undefined): string | null {
	const status = party?.status;
	// A merc on their own joins a server directly, queue or not.
	if (!(party && status) || partyMembers(status).length < 2) {
		return null;
	}
	if (status.queue) {
		return "Your party is already in the queue";
	}
	return party.busy("queue") ? "Your party is joining the queue" : null;
}

function ServerLine({
	onJoin,
	rest,
	server,
	source,
	watchable,
}: {
	onJoin: (server: ActivityServer) => void;
	/** Why Join now rests, or null when it works. */
	rest: string | null;
	server: ExpeditionServerView;
	source: ActivityServer;
	/** A public match is on it, to watch from the live page. */
	watchable: boolean;
}) {
	const map = findMapById(server.mapId)?.label ?? server.mapId;
	return (
		<li
			className={server.full ? "is-full" : ""}
			data-testid="expedition-server"
		>
			<div className="xs-map">
				<b>
					<MapLink fallback={map} mapId={server.mapId} />
				</b>
				<span className="xs-endless">Endless survival</span>
				<AotTags side={aotMissionSide(source)} size="sm" />
			</div>
			<div className="xs-facts">
				<span>
					{server.players} / {server.maxPlayers} mercs
					{server.held > 0 ? `, ${server.held} held` : null}
				</span>
				<ServerPing location={server.location} pingUrl={server.pingUrl} />
			</div>
			<div className="xs-go">
				{watchable ? (
					<Link
						className="rn-btn rn-btn--sm"
						data-testid="expedition-watch"
						href={watchMatchPath(source.id) as Route}
					>
						Watch
					</Link>
				) : null}
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					data-testid="expedition-join"
					disabled={server.full || !server.connectAddress || rest !== null}
					onClick={() => onJoin(source)}
					type="button"
				>
					{server.full ? "Full" : "Join now"}
					{rest && !server.full ? (
						<span className="sr-only">. {rest}</span>
					) : null}
				</button>
			</div>
		</li>
	);
}

export function ExpeditionServers({
	activity: servers,
	asking = false,
	joinPending = false,
	onJoin,
	party,
	selected,
}: {
	/** Null: no answer yet, not even the server's own (play-seed.tsx). */
	activity: readonly ActivityServer[] | null;
	/** True while the servers are the ones the page came with: they have no
	 * address yet, so their Join now is grey. */
	asking?: boolean;
	/** True while it is not known whether this merc has the queue. */
	joinPending?: boolean;
	onJoin: (server: ActivityServer) => void;
	party?: PartyState;
	selected: PlaylistState;
}) {
	const activity = servers ?? [];
	const views = expeditionServerViews(activity);
	const watch = useWatchList(views.some((view) => view.players > 0));
	const watchable = new Set(
		(watch?.matches ?? []).map((match) => match.serverId)
	);
	const byId = new Map(activity.map((server) => [server.id, server]));
	const status = party?.status ?? null;
	const queueOpen = Boolean(status?.open);
	const members = status ? partyMembers(status).length : 1;
	const leadsParty = Boolean(status && members > 1 && isPartyLeader(status));
	const room = views.some(
		(view) => !view.full && (asking || view.connectAddress)
	);
	const mercs = views.reduce((total, view) => total + view.players, 0);
	const queue = status?.queue ?? null;
	const rest = restReason(party);

	async function joinThroughQueue() {
		if (!party) {
			return;
		}
		party.setSelection({
			entryIds: selected.current.entries.map((entry) => entry.id),
			pick: "chosen",
		});
		// Before the answer: it can hold a ready slot already.
		promiseLaunch(true);
		if (!(await party.queue())) {
			promiseLaunch(false);
		}
	}

	const viaQueue = queueOpen && (leadsParty || !room);
	// Its room for a merc who was signed in here last (.pl-hold).
	const joinSoon = joinPending && !queueOpen && !room;
	return (
		<section
			aria-label="Live Expedition servers"
			className="xs-card"
			data-testid="expedition-servers"
		>
			<header>
				<b>Live servers</b>
				{servers ? (
					<span>
						{views.length} up · {mercs} merc{mercs === 1 ? "" : "s"} playing
					</span>
				) : null}
			</header>
			{views.length > 0 ? (
				<ul>
					{views.map((view) => {
						const source = byId.get(view.id);
						return source ? (
							<ServerLine
								key={view.id}
								onJoin={leadsParty ? () => void joinThroughQueue() : onJoin}
								rest={rest}
								server={view}
								source={source}
								watchable={watchable.has(view.id)}
							/>
						) : null;
					})}
				</ul>
			) : servers ? (
				<p>No Expedition server is up right now. Join now starts one.</p>
			) : (
				<SkelBar height={15} width="70%" />
			)}
			{joinSoon ? (
				<button
					className="rn-btn rn-btn--go xs-join pl-hold"
					disabled
					type="button"
				>
					Join now
					<small>A server wakes for you; TF2 opens when it is up</small>
				</button>
			) : null}
			{viaQueue ? (
				<button
					className="rn-btn rn-btn--go xs-join"
					data-testid="expedition-join-best"
					disabled={Boolean(queue) || party?.busy("queue")}
					onClick={() => void joinThroughQueue()}
					type="button"
				>
					{leadsParty ? "Join now with your party" : "Join now"}
					<small>
						{leadsParty
							? `The best server with room for all ${members} of you; they get the same link`
							: "A server wakes for you; TF2 opens when it is up"}
					</small>
				</button>
			) : null}
		</section>
	);
}
