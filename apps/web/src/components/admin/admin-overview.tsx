"use client";

// /admin: what needs a person right now. The tiles lead to the page that
// answers them, under them the live servers and the newest staff actions,
// and for an admin the enlistment list. A number that is not known yet is
// not drawn, never a made-up 0.

import { STAFF_ACTIONS_MAX, type StaffAction } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import { useLiveCounts } from "@/components/chat/use-live-counts";
import { useTimeZone } from "@/lib/time-zone/store";

import { formatWhen, shortWhen } from "./admin-api";
import { useDesk } from "./admin-desk";
import { AdminEnlistments } from "./admin-enlistments";
import { Empty, Facts, Row, Rows } from "./admin-rows";
import { useStaff } from "./admin-staff-context";
import { LoadFailed, LoadWait } from "./admin-wait";
import { useAdminRead } from "./use-admin-read";

interface FleetNow {
	cap: number;
	/** Null while the server host does not answer. */
	running: number | null;
}

function parseFleet(value: unknown): FleetNow | null {
	const view = value as {
		maxActive?: unknown;
		usage?: { active?: unknown } | null;
	} | null;
	if (typeof view?.maxActive !== "number") {
		return null;
	}
	const active = view.usage?.active;
	return {
		cap: view.maxActive,
		running: typeof active === "number" ? active : null,
	};
}

/** How many servers run a build behind master. */
function parseBehind(value: unknown): { behind: number } | null {
	const servers = (value as { servers?: unknown } | null)?.servers;
	return Array.isArray(servers)
		? {
				behind: servers.filter(
					(server: { match?: unknown } | null) => server?.match === "behind"
				).length,
			}
		: null;
}

function parseEnlisted(value: unknown): { total: number } | null {
	const total = (value as { total?: unknown } | null)?.total;
	return typeof total === "number" ? { total } : null;
}

function Tile({
	alert = false,
	href,
	label,
	testId,
	value,
}: Readonly<{
	/** The number means work for staff: the tile is red. */
	alert?: boolean;
	href: string;
	label: string;
	testId: string;
	value: number | string;
}>) {
	return (
		<Link
			className="rn-staff__tile"
			data-alert={alert || undefined}
			data-testid={testId}
			href={href as Route}
		>
			<b>{value}</b>
			<span>{label}</span>
		</Link>
	);
}

/** The tiles; each stands once its number is known. */
function Tiles() {
	const isAdmin = useStaff()?.role === "admin";
	const { overview } = useDesk();
	const fleet = useAdminRead(
		isAdmin ? "/api/renown/admin/fleet" : null,
		parseFleet
	).data;
	const builds = useAdminRead(
		isAdmin ? "/api/renown/admin/server-builds" : null,
		parseBehind
	).data;
	const enlisted = useAdminRead(
		isAdmin ? "/api/renown/admin/enlistments" : null,
		parseEnlisted
	).data;
	return (
		<div className="rn-staff__tiles" data-testid="admin-tiles">
			{overview ? (
				<>
					<Tile
						alert={overview.reports > 0}
						href="/admin/moderation"
						label="Reports that wait"
						testId="tile-reports"
						value={overview.reports}
					/>
					<Tile
						href="/admin/moderation/muted"
						label="Muted or banned in chat"
						testId="tile-muted"
						value={overview.mutes}
					/>
					{overview.applications > 0 ? (
						<Tile
							alert
							href="/admin/applications"
							label="Applications that wait"
							testId="tile-applications"
							value={overview.applications}
						/>
					) : null}
					{overview.submissions > 0 ? (
						<Tile
							alert
							href="/admin/creators"
							label="Workshop items that wait"
							testId="tile-submissions"
							value={overview.submissions}
						/>
					) : null}
				</>
			) : null}
			{fleet && fleet.running !== null ? (
				<Tile
					alert={(builds?.behind ?? 0) > 0}
					href="/admin/servers"
					label={
						builds && builds.behind > 0
							? `Servers running, ${builds.behind} behind master`
							: "Servers running"
					}
					testId="tile-servers"
					value={`${fleet.running}/${fleet.cap}`}
				/>
			) : null}
			{enlisted ? (
				<Tile
					href="#enlistment-list"
					label="Enlisted"
					testId="tile-enlisted"
					value={enlisted.total}
				/>
			) : null}
		</div>
	);
}

function LiveServers() {
	const zone = useTimeZone();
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
				<span>{formatWhen(counts.at, zone)}</span>
			</div>
			<p className="rn-staff__line">
				{counts.playing} playing · {counts.queued} in the queue ·{" "}
				{counts.inChat} in the chat · {counts.servers.length} servers up
			</p>
			{counts.servers.length > 0 ? (
				<Rows>
					{counts.servers.map((server) => (
						<Row key={server.serverId}>
							<p className="rn-staff__name">
								{server.label}
								<span className="rn-tag">
									{server.players}/{server.maxPlayers}
								</span>
							</p>
							<Facts facts={[server.map]} />
						</Row>
					))}
				</Rows>
			) : (
				<Empty>No game server is up.</Empty>
			)}
		</section>
	);
}

function ActionRow({ action }: Readonly<{ action: StaffAction }>) {
	const zone = useTimeZone();
	return (
		<Row>
			<p className="rn-staff__name rn-staff__name--small">
				{action.target ? `${action.label} ${action.target}` : action.label}
			</p>
			<Facts
				facts={[`by ${action.by}`, shortWhen(action.at, zone), action.reason]}
			/>
		</Row>
	);
}

function LatestActions() {
	const { failed, overview, refresh } = useDesk();
	if (!overview) {
		return failed ? <LoadFailed onRetry={refresh} /> : <LoadWait />;
	}
	return (
		<section className="rn-panel admin-section" data-testid="admin-actions">
			<div className="admin-section__heading">
				<div>
					<h2>Latest staff actions</h2>
				</div>
			</div>
			{overview.actions.length > 0 ? (
				<Rows>
					{overview.actions.map((action) => (
						<ActionRow action={action} key={action.id} />
					))}
				</Rows>
			) : (
				<Empty>Nothing yet.</Empty>
			)}
			{overview.actions.length >= STAFF_ACTIONS_MAX ? (
				<p className="admin-section__note rn-staff__more">
					The newest {STAFF_ACTIONS_MAX}.
				</p>
			) : null}
			<Link
				className="rn-btn rn-btn--sm rn-staff__more"
				href={"/admin/moderation/log" as Route}
			>
				Whole log
			</Link>
		</section>
	);
}

export function AdminOverviewPage() {
	const isAdmin = useStaff()?.role === "admin";
	return (
		<>
			<Tiles />
			<LiveServers />
			<LatestActions />
			{isAdmin ? <AdminEnlistments /> : null}
		</>
	);
}
