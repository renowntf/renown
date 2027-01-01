"use client";

// Finding a merc by Steam ID, profile link or name
// (GET /api/renown/admin/players): the search of the Players page and of
// "Add a mod" on the Team page.

import {
	type AdminPlayer,
	customLinkName,
	PLAYER_QUERY_MAX,
	parseAdminPlayers,
} from "@renown/game-data";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { adminRead } from "./admin-api";

/** The fewest letters a search takes, and the most rows it answers. */
const SEARCH_MIN = 2;
export const SEARCH_ROWS = 20;

export type PlayerSearch =
	| { status: "idle" }
	| { status: "loading" }
	| { error: string; status: "failed" }
	| {
			/** They asked with a steamcommunity.com/id/ link. */
			customLink: boolean;
			players: AdminPlayer[];
			status: "done";
	  };

/** What the API looks for: the 17 digits of a steamcommunity.com profile
 *  link, or the text as it was typed, as long as the API takes it. */
export function searchText(typed: string): string {
	const text = typed.trim();
	const linked = /steamcommunity\.com\/profiles\/(\d{17})/i.exec(text)?.[1];
	return linked ?? text.slice(0, PLAYER_QUERY_MAX);
}

/** Whether two searches ask the API for the same. The second one has to ask
 *  again by itself (`reload`): nothing on the page changes with it. */
export const sameSearch = (one: string, other: string) =>
	searchText(one) === searchText(other);

/** The players a query finds; idle below two characters. `reload` asks again
 *  and keeps the rows on the page meanwhile. */
export function usePlayerSearch(query: string) {
	const [search, setSearch] = useState<PlayerSearch>({ status: "idle" });
	const [turn, setTurn] = useState(0);
	const q = searchText(query);
	useEffect(() => {
		setSearch({ status: q.length < SEARCH_MIN ? "idle" : "loading" });
	}, [q]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: turn asks again
	useEffect(() => {
		if (q.length < SEARCH_MIN) {
			return;
		}
		const controller = new AbortController();
		adminRead(
			`/api/renown/admin/players?q=${encodeURIComponent(q)}`,
			parseAdminPlayers,
			controller.signal
		).then((next) => {
			if (controller.signal.aborted) {
				return;
			}
			setSearch(
				"error" in next
					? { error: next.error, status: "failed" }
					: {
							customLink: customLinkName(q) !== null,
							players: next.data.players,
							status: "done",
						}
			);
		});
		return () => controller.abort();
	}, [q, turn]);
	const reload = useCallback(() => setTurn((value) => value + 1), []);
	return { reload, search };
}

/** The one wide search field. */
export function PlayerSearchForm({
	autoFocus = false,
	initial,
	onSearch,
}: Readonly<{
	autoFocus?: boolean;
	initial: string;
	onSearch: (query: string) => void;
}>) {
	const [text, setText] = useState(initial);
	useEffect(() => setText(initial), [initial]);
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		onSearch(text.trim());
	};
	return (
		<search>
			<form className="rn-staff__find rn-staff__find--wide" onSubmit={submit}>
				<label>
					Name, Steam ID or profile link
					<input
						autoComplete="off"
						// biome-ignore lint/a11y/noAutofocus: the page is this search
						autoFocus={autoFocus}
						className="rn-input"
						maxLength={PLAYER_QUERY_MAX}
						minLength={SEARCH_MIN}
						name="q"
						onChange={(event) => setText(event.target.value)}
						required
						spellCheck={false}
						type="search"
						value={text}
					/>
				</label>
				<button className="rn-btn rn-btn--blu" type="submit">
					Search
				</button>
			</form>
		</search>
	);
}
