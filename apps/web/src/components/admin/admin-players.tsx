"use client";

// /admin/players: find a merc by Steam ID or name. Each row shows the
// profile, the sign-ins linked to the account, the role, a chat mute or ban
// in force, and links to the public profile (while it is open) and to a
// report trace. The search sits in the address (?q=), so Back and Forward
// keep it.

import {
	type AdminPlayer,
	type PlayerLink,
	parseAdminPlayers,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";

import { AdminEnlistments } from "@/components/admin/admin-enlistments";
import { RecordsLink } from "@/components/portal/records-parts";
import { RosetteMark } from "@/components/shell/rosette-mark";

import { adminRead, formatWhen } from "./admin-api";
import { RoleTag, useStaff } from "./admin-staff-context";

const LINK_LABEL: Readonly<Record<PlayerLink, string>> = {
	discord: "Discord",
	email: "Email",
	github: "GitHub",
	steam: "Steam",
};

export type PlayerSearch =
	| { status: "idle" }
	| { status: "loading" }
	| { error: string; status: "failed" }
	| { players: AdminPlayer[]; status: "done" };

/** The players a query finds; idle below two characters. */
export function usePlayerSearch(query: string): PlayerSearch {
	const [state, setState] = useState<PlayerSearch>({ status: "idle" });
	useEffect(() => {
		const q = query.trim();
		if (q.length < 2) {
			setState({ status: "idle" });
			return;
		}
		const controller = new AbortController();
		setState({ status: "loading" });
		adminRead(
			`/api/renown/admin/players?q=${encodeURIComponent(q)}`,
			parseAdminPlayers,
			controller.signal
		).then((next) => {
			if (controller.signal.aborted) {
				return;
			}
			setState(
				"error" in next
					? { error: next.error, status: "failed" }
					: { players: next.data.players, status: "done" }
			);
		});
		return () => controller.abort();
	}, [query]);
	return state;
}

/** The search box: submits a trimmed query of 2 to 64 characters. */
export function PlayerSearchForm({
	initial,
	label,
	onSearch,
}: Readonly<{
	initial: string;
	label: string;
	onSearch: (query: string) => void;
}>) {
	const [text, setText] = useState(initial);
	useEffect(() => setText(initial), [initial]);
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		onSearch(text.trim());
	};
	return (
		<form className="rn-staff__search" onSubmit={submit} role="search">
			<label>
				{label}
				<input
					autoComplete="off"
					maxLength={64}
					minLength={2}
					name="q"
					onChange={(event) => setText(event.target.value)}
					placeholder="76561198000000000 or a name"
					required
					type="search"
					value={text}
				/>
			</label>
			<button className="rn-btn rn-btn--go" type="submit">
				Search
			</button>
		</form>
	);
}

/** What a search found: the rows, or why there are none. */
export function PlayerResults({
	action,
	search,
}: Readonly<{
	/** An extra control at the end of each row (the Team page's). */
	action?: (player: AdminPlayer) => ReactNode;
	search: PlayerSearch;
}>) {
	if (search.status === "idle" || search.status === "loading") {
		return null;
	}
	if (search.status === "failed") {
		return (
			<p className="admin-section__note" role="alert">
				The search failed: {search.error}.
			</p>
		);
	}
	if (search.players.length === 0) {
		return <p className="admin-section__note">No merc matches that.</p>;
	}
	return (
		<ul className="rn-staff__players" data-testid="admin-players">
			{search.players.map((player) => (
				<PlayerRow
					action={action?.(player)}
					key={player.userId ?? player.steamId}
					player={player}
				/>
			))}
		</ul>
	);
}

function PlayerRow({
	action,
	player,
}: Readonly<{ action?: ReactNode; player: AdminPlayer }>) {
	const mute = player.chatMute;
	return (
		<li className="rn-staff__player">
			{player.image ? (
				// biome-ignore lint/performance/noImgElement: Steam avatars come from Steam's own host
				<img alt="" height={48} src={player.image} width={48} />
			) : (
				<span aria-hidden="true" className="rn-staff__avatar">
					<RosetteMark />
				</span>
			)}
			<div className="rn-staff__player-main">
				<p className="rn-staff__player-name">
					<strong>{player.name}</strong>
					{player.role ? <RoleTag role={player.role} /> : null}
					{player.banned ? (
						<span className="rn-tag rn-staff__tag--red">Account banned</span>
					) : null}
					{player.userId ? null : (
						<span className="rn-tag">No site account</span>
					)}
				</p>
				<dl className="rn-staff__facts">
					{player.steamId ? (
						<div>
							<dt>Steam ID</dt>
							<dd>{player.steamId}</dd>
						</div>
					) : null}
					{player.joinedAt ? (
						<div>
							<dt>Joined</dt>
							<dd>{formatWhen(player.joinedAt)}</dd>
						</div>
					) : null}
					{player.lastGame ? (
						<div>
							<dt>Last game</dt>
							<dd>
								{formatWhen(player.lastGame.at)}
								{player.lastGame.serverId
									? ` on ${player.lastGame.serverId}`
									: ""}
							</dd>
						</div>
					) : null}
					{player.links.length > 0 ? (
						<div>
							<dt>Sign-ins</dt>
							<dd>{player.links.map((link) => LINK_LABEL[link]).join(", ")}</dd>
						</div>
					) : null}
					{mute ? (
						<div>
							<dt>{mute.until ? "Muted" : "Chat ban"}</dt>
							<dd>
								{mute.until ? `until ${formatWhen(mute.until)}, ` : ""}
								by {mute.by}
								{mute.reason ? `: ${mute.reason}` : ""}
							</dd>
						</div>
					) : null}
				</dl>
			</div>
			<div className="rn-staff__player-links">
				{player.steamId ? (
					<>
						<RecordsLink
							action
							className="rn-btn rn-btn--sm"
							href={`/records/player/${player.steamId}`}
						>
							Profile
						</RecordsLink>
						<Link
							className="rn-btn rn-btn--sm"
							href={`/admin/moderation/trace?trace=${player.steamId}`}
						>
							Trace
						</Link>
					</>
				) : null}
				{action}
			</div>
		</li>
	);
}

export function AdminPlayersPage() {
	const router = useRouter();
	const query = useSearchParams().get("q") ?? "";
	const search = usePlayerSearch(query);
	const me = useStaff();
	return (
		<>
			<section className="rn-panel admin-section">
				<PlayerSearchForm
					initial={query}
					label="Steam ID or name"
					onSearch={(next) =>
						router.push(`/admin/players?q=${encodeURIComponent(next)}` as Route)
					}
				/>
				<PlayerResults search={search} />
			</section>
			{me?.role === "admin" ? <AdminEnlistments /> : null}
		</>
	);
}
