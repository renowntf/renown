"use client";

// /admin: the live servers and the mercs on them now (the site's live
// counts, kept current by the event stream), what waits for staff (open chat
// reports, mutes in force) and the newest staff actions. Each part shows
// once its answer came; one that failed says so.

import {
	type AdminOverview as Overview,
	parseAdminOverview,
} from "@renown/game-data";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useLiveCounts } from "@/components/chat/use-live-counts";

import { adminRead, formatWhen } from "./admin-api";

function Tile({
	alert = false,
	href,
	label,
	value,
}: Readonly<{
	/** The number means work for staff: the tile is red. */
	alert?: boolean;
	href?: "/admin/moderation";
	label: string;
	value: number;
}>) {
	const body = (
		<>
			<b>{value}</b>
			<span>{label}</span>
		</>
	);
	return href ? (
		<Link
			className="rn-staff__tile rn-staff__tile--link"
			data-alert={alert}
			href={href}
		>
			{body}
		</Link>
	) : (
		<div className="rn-staff__tile">{body}</div>
	);
}

function LiveServers() {
	const counts = useLiveCounts(true);
	if (!counts) {
		return null;
	}
	return (
		<section className="rn-panel admin-section" data-testid="admin-live">
			<div className="admin-section__heading">
				<div>
					<h2>Servers and players now</h2>
				</div>
				<span>{formatWhen(counts.at)}</span>
			</div>
			<div className="rn-staff__tiles">
				<Tile label="Playing" value={counts.playing} />
				<Tile label="In the queue" value={counts.queued} />
				<Tile label="In the chat" value={counts.inChat} />
				<Tile label="Servers up" value={counts.servers.length} />
			</div>
			{counts.servers.length > 0 ? (
				<ul className="rn-staff__rows">
					{counts.servers.map((server) => (
						<li key={server.serverId}>
							<strong>{server.label}</strong>
							<span>{server.map}</span>
							<span className="rn-tag">
								{server.players}/{server.maxPlayers}
							</span>
						</li>
					))}
				</ul>
			) : (
				<p className="admin-section__note">No game server is up.</p>
			)}
		</section>
	);
}

function StaffQueue() {
	const [state, setState] = useState<
		{ data: Overview } | { error: string } | null
	>(null);
	useEffect(() => {
		const controller = new AbortController();
		adminRead(
			"/api/renown/admin/overview",
			parseAdminOverview,
			controller.signal
		).then((next) => {
			if (!controller.signal.aborted) {
				setState(next);
			}
		});
		return () => controller.abort();
	}, []);
	if (!state) {
		return null;
	}
	if ("error" in state) {
		return (
			<section className="rn-panel admin-section rn-staff__failed">
				<p role="alert">Staff counts did not load: {state.error}.</p>
			</section>
		);
	}
	const { actions, mutes, reports } = state.data;
	return (
		<>
			<section className="rn-panel admin-section" data-testid="admin-waiting">
				<div className="admin-section__heading">
					<div>
						<h2>Waiting for staff</h2>
					</div>
				</div>
				<div className="rn-staff__tiles">
					<Tile
						alert={reports > 0}
						href="/admin/moderation"
						label="Open chat reports"
						value={reports}
					/>
					<Tile href="/admin/moderation" label="Mutes and bans" value={mutes} />
				</div>
			</section>
			<section className="rn-panel admin-section" data-testid="admin-actions">
				<div className="admin-section__heading">
					<div>
						<h2>Recent staff actions</h2>
					</div>
				</div>
				{actions.length > 0 ? (
					<ul className="rn-staff__rows">
						{actions.map((action) => (
							<li key={action.id}>
								<strong>{action.label}</strong>
								{action.target ? <span>{action.target}</span> : null}
								<span>by {action.by}</span>
								{action.reason ? <em>{action.reason}</em> : null}
								<time dateTime={action.at}>{formatWhen(action.at)}</time>
							</li>
						))}
					</ul>
				) : (
					<p className="admin-section__note">No staff action yet.</p>
				)}
			</section>
		</>
	);
}

export function AdminOverviewPage() {
	return (
		<>
			<LiveServers />
			<StaffQueue />
		</>
	);
}
