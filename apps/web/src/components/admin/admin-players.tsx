"use client";

// /admin/players: find a merc by Steam ID, profile link or name. Each row
// shows the account, its role, a chat mute or ban and a Renown Pass in force,
// with what staff can do about it (a Pass: admins only). The search sits in
// the address (?q=), so Back and Forward keep it.

import type { AdminPlayer, PlayerLink } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";

import { zoneDay } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { liftChatMute } from "../chat/chat-api";
import { shortWhen } from "./admin-api";
import { useDesk } from "./admin-desk";
import { MuteSheet, type MuteTarget } from "./admin-mute-sheet";
import {
	type PlayerSearch,
	PlayerSearchForm,
	SEARCH_ROWS,
	sameSearch,
	usePlayerSearch,
} from "./admin-player-search";
import { Empty, Facts, Row, Rows, StaffFace } from "./admin-rows";
import { RoleTag, useStaff } from "./admin-staff-context";
import { LoadFailed } from "./admin-wait";
import { type ModChange, ModRoleSheet } from "./mod-role-sheet";
import { onePress } from "./one-press";
import { type PassChange, PassSheet } from "./pass-sheet";

const LINK_LABEL: Readonly<Record<PlayerLink, string>> = {
	discord: "Discord",
	email: "Email",
	github: "GitHub",
	steam: "Steam",
};

function MuteTag({ mute }: Readonly<{ mute: AdminPlayer["chatMute"] }>) {
	const zone = useTimeZone();
	if (!mute) {
		return null;
	}
	return mute.until === null ? (
		<span className="rn-tag rn-tag--red">Chat ban</span>
	) : (
		<span className="rn-tag rn-staff__tag--tan">
			Muted until {shortWhen(mute.until, zone)}
		</span>
	);
}

/** Banned from the whole site, or from these game servers only. */
function BannedTag({ player }: Readonly<{ player: AdminPlayer }>) {
	if (!player.banned) {
		return null;
	}
	return (
		<span className="rn-tag rn-tag--red">
			{player.bannedOn?.length
				? `Banned on ${player.bannedOn.join(", ")}`
				: "Banned"}
		</span>
	);
}

/** What is known of a merc without a site account. */
function noAccount(player: AdminPlayer): string | null {
	if (player.userId) {
		return null;
	}
	return player.lastGame ? "Played only, no site account" : "No site account";
}

function PlayerRow({
	buttons,
	player,
}: Readonly<{ buttons: ReactNode; player: AdminPlayer }>) {
	const zone = useTimeZone();
	const { chatMute, lastGame } = player;
	return (
		<Row
			buttons={buttons}
			face={<StaffFace image={player.image} />}
			testId="admin-player"
		>
			<p className="rn-staff__name">
				{player.name}
				{player.role ? <RoleTag role={player.role} /> : null}
				<BannedTag player={player} />
				<MuteTag mute={chatMute} />
				{player.pass ? (
					<span className="rn-tag rn-staff__tag--tan">
						Pass until {shortWhen(player.pass.until, zone)}
					</span>
				) : null}
			</p>
			<Facts
				facts={[
					player.steamId,
					player.joinedAt ? `Joined ${zoneDay(player.joinedAt, zone)}` : null,
					noAccount(player),
					lastGame
						? `Last game ${shortWhen(lastGame.at, zone)}${
								lastGame.serverId ? ` on ${lastGame.serverId}` : ""
							}`
						: null,
					player.links.map((link) => LINK_LABEL[link]).join(", "),
				]}
			/>
			{chatMute ? (
				<p className="rn-staff__note">
					Chat: by {chatMute.by}
					{chatMute.reason ? `, ${chatMute.reason}` : ""}
				</p>
			) : null}
		</Row>
	);
}

/** What a search found: the rows, or why there are none. */
export function PlayerResults({
	buttons,
	onRetry,
	search,
}: Readonly<{
	/** The buttons at the end of a row. */
	buttons: (player: AdminPlayer) => ReactNode;
	onRetry: () => void;
	search: PlayerSearch;
}>) {
	if (search.status === "idle") {
		return <Empty>Type at least 2 letters.</Empty>;
	}
	if (search.status === "loading") {
		return <Empty>Searching</Empty>;
	}
	if (search.status === "failed") {
		return <LoadFailed onRetry={onRetry} />;
	}
	if (search.players.length === 0) {
		return (
			<Empty>
				{search.customLink
					? "No merc found for that link. Paste their steamcommunity.com/profiles/ link or their Steam ID, 17 digits."
					: "No merc matches that."}
			</Empty>
		);
	}
	return (
		<>
			<Rows testId="admin-players">
				{search.players.map((player) => (
					<PlayerRow
						buttons={buttons(player)}
						key={player.userId ?? player.steamId}
						player={player}
					/>
				))}
			</Rows>
			{search.players.length >= SEARCH_ROWS ? (
				<p className="admin-section__note rn-staff__more">
					Showing the first {SEARCH_ROWS}. Type more to narrow it.
				</p>
			) : null}
		</>
	);
}

export function AdminPlayersPage() {
	const router = useRouter();
	const query = useSearchParams().get("q") ?? "";
	const { reload, search } = usePlayerSearch(query);
	const me = useStaff();
	const desk = useDesk();
	const [message, setMessage] = useState("");
	const [muting, setMuting] = useState<MuteTarget | null>(null);
	const [change, setChange] = useState<ModChange | null>(null);
	const [passing, setPassing] = useState<PassChange | null>(null);
	const [busy, setBusy] = useState(false);
	const [press] = useState(() => onePress(setBusy));
	/** The rows a Lift was pressed on: the next one waits for newer rows. */
	const [lifted, setLifted] = useState<PlayerSearch | null>(null);
	const reread = () => {
		reload();
		desk.refresh();
	};
	/** Closes the sheet and reads again, after Cancel too: a change whose
	 *  answer got lost is made all the same. */
	const close = () => {
		setMuting(null);
		setChange(null);
		setPassing(null);
		reread();
	};
	const done = (words: string) => {
		setMessage(words);
		close();
	};
	const lift = (player: AdminPlayer, steamId: string) =>
		void press(() => liftChatMute(steamId, player.chatMute?.at), {
			done: `${player.name} can write in chat again.`,
			read: () => {
				setLifted(search);
				reread();
			},
			say: setMessage,
		});

	const buttons = (player: AdminPlayer) => {
		const { steamId, userId } = player;
		const mayChangeRole =
			me?.role === "admin" &&
			userId !== null &&
			userId !== me.id &&
			player.role !== "admin";
		return (
			<>
				{steamId && player.chatMute ? (
					<button
						className="rn-btn rn-btn--sm"
						disabled={busy || lifted === search}
						onClick={() => lift(player, steamId)}
						type="button"
					>
						Lift
					</button>
				) : null}
				{steamId && !player.chatMute ? (
					<button
						className="rn-btn rn-btn--sm rn-btn--red"
						onClick={() => setMuting({ name: player.name, steamId })}
						type="button"
					>
						Mute or ban
					</button>
				) : null}
				{steamId ? (
					<>
						<Link
							className="rn-btn rn-btn--sm"
							href={`/admin/moderation/trace?q=${steamId}` as Route}
						>
							Trace
						</Link>
						<Link
							className="rn-btn rn-btn--sm"
							href={`/admin/players/history?player=${steamId}` as Route}
						>
							History
						</Link>
						<a
							className="rn-btn rn-btn--sm"
							href={`https://steamcommunity.com/profiles/${steamId}`}
							rel="noopener noreferrer"
							target="_blank"
						>
							Steam profile
						</a>
					</>
				) : null}
				{me?.role === "admin" && steamId && userId ? (
					<button
						className={`rn-btn rn-btn--sm rn-btn--${player.pass ? "red" : "blu"}`}
						onClick={() =>
							setPassing({
								holds: player.pass !== null,
								name: player.name,
								steamId,
							})
						}
						type="button"
					>
						{player.pass ? "End Pass" : "Give Pass"}
					</button>
				) : null}
				{mayChangeRole ? (
					<button
						className={`rn-btn rn-btn--sm rn-btn--${player.role ? "red" : "blu"}`}
						onClick={() =>
							setChange({
								name: player.name,
								role: player.role ? null : "mod",
								userId,
							})
						}
						type="button"
					>
						{player.role ? "Take back mod" : "Make mod"}
					</button>
				) : null}
			</>
		);
	};

	return (
		<section className="rn-panel admin-section">
			<PlayerSearchForm
				autoFocus
				initial={query}
				onSearch={(next) => {
					setMessage("");
					if (sameSearch(next, query)) {
						reload();
						return;
					}
					router.push(`/admin/players?q=${encodeURIComponent(next)}` as Route);
				}}
			/>
			{message ? (
				<p aria-live="polite" className="rn-staff__message" role="status">
					{message}
				</p>
			) : null}
			<PlayerResults buttons={buttons} onRetry={reload} search={search} />
			{muting ? (
				<MuteSheet
					onClose={close}
					onDone={(_, words) => done(words)}
					target={muting}
				/>
			) : null}
			{passing ? (
				<PassSheet change={passing} onClose={close} onDone={done} />
			) : null}
			{change ? (
				<ModRoleSheet change={change} onClose={close} onDone={done} />
			) : null}
		</section>
	);
}
