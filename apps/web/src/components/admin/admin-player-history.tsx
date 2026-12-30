"use client";

// /admin/players/history?player=<Steam ID>: one merc's account history for
// staff, the same list the merc reads on /account/history.

import type { Route } from "next";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { AccountHistoryView } from "../history/account-history";
import { usePlayerSearch } from "./admin-player-search";
import { Empty } from "./admin-rows";

const STEAM_ID = /^\d{17}$/;

export function AdminPlayerHistoryPage() {
	const player = useSearchParams().get("player") ?? "";
	const steamId = STEAM_ID.test(player) ? player : "";
	const { search } = usePlayerSearch(steamId);
	const name =
		search.status === "done"
			? search.players.find((entry) => entry.steamId === steamId)?.name
			: undefined;
	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<h2>{name ? `History of ${name}` : "History"}</h2>
			</div>
			<p className="admin-section__note">
				{steamId ? `${steamId} · ` : null}
				<Link href={`/admin/players${steamId && `?q=${steamId}`}` as Route}>
					Back to Players
				</Link>
			</p>
			{steamId ? (
				<AccountHistoryView
					api={`/api/renown/admin/players/${steamId}/history`}
					base={`/admin/players/history?player=${steamId}`}
					keep="renown.admin.player-history"
					key={steamId}
					wall
				/>
			) : (
				<Empty>Find a merc on Players and open their history there.</Empty>
			)}
		</section>
	);
}
