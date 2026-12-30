"use client";

// Who may join the private server: the host adds a merc by Steam ID or
// profile link, the whole party at once, or Steam friends from the list.
// The sheet stays open, so several can be added one after the other. On a
// phone it is the bottom drawer (PartySheet).

import { type PartyStatus, steamIdFrom } from "@renown/game-data";
import { type FormEvent, useEffect, useState } from "react";

import { FRIEND_STATUS_LABELS, sortFriends } from "../friends-view";
import { askPartyDesk } from "../party-request";
import { partyMembers } from "../party-roster";
import { FriendsTrouble, FriendsWait } from "../portal/party-friends";
import { PartySheet, SheetHead } from "../portal/party-parts";
import { usePartyFriends } from "../use-party-friends";
import { PersonRow } from "./person-row";

const NOT_AN_ID =
	"Enter a 17-digit Steam ID, or a steamcommunity.com/profiles link.";

interface AddProps {
	busy: boolean;
	/** The Steam IDs already on the list. */
	listed: ReadonlySet<string>;
	/** Adds mercs; answers what went wrong, or null. */
	onAdd: (steamIds: string[]) => Promise<string | null>;
}

function AddById({ busy, listed, onAdd }: Readonly<AddProps>) {
	const [typed, setTyped] = useState("");
	const [note, setNote] = useState<{ good: boolean; text: string } | null>(
		null
	);
	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const steamId = steamIdFrom(typed);
		if (!steamId) {
			setNote({ good: false, text: NOT_AN_ID });
			return;
		}
		if (listed.has(steamId)) {
			setNote({ good: true, text: "They are on the list already." });
			return;
		}
		const error = await onAdd([steamId]);
		setNote(
			error
				? { good: false, text: error }
				: { good: true, text: `Added ${steamId}.` }
		);
		if (!error) {
			setTyped("");
		}
	};
	const wrong = note?.good === false;
	return (
		<section aria-labelledby="private-by-id" className="pt-join">
			<h3 id="private-by-id">By Steam ID</h3>
			<form className="pt-join__row" onSubmit={submit}>
				<input
					aria-describedby={note ? "private-by-id-note" : undefined}
					aria-invalid={wrong || undefined}
					aria-label="Steam ID or profile link"
					autoComplete="off"
					className="rn-input"
					data-testid="private-steam-id"
					enterKeyHint="done"
					maxLength={200}
					onChange={(event) => {
						setTyped(event.target.value);
						setNote(null);
					}}
					placeholder="Steam ID or profile link"
					spellCheck={false}
					value={typed}
				/>
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					disabled={!typed.trim() || busy}
					type="submit"
				>
					Add
				</button>
			</form>
			{note ? (
				<p
					className={wrong ? "pt-join__error" : "pt-join__hint"}
					id="private-by-id-note"
					role={wrong ? "alert" : "status"}
				>
					{note.text}
				</p>
			) : null}
		</section>
	);
}

/** The party, only when it has someone who is not on the list. */
function AddParty({ busy, listed, onAdd }: Readonly<AddProps>) {
	const [party, setParty] = useState<PartyStatus | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		askPartyDesk("", undefined, controller.signal)
			.then((answer) => {
				if (answer.kind === "status") {
					setParty(answer.status);
				}
			})
			// Without the party the other two ways to add still work.
			.catch(() => undefined);
		return () => controller.abort();
	}, []);
	const missing = party
		? partyMembers(party).filter(
				(member) => !(member.you || listed.has(member.steamId))
			)
		: [];
	if (missing.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="private-party" className="pt-join">
			<h3 id="private-party">Your party</h3>
			<div className="pt-join__row">
				<p className="pt-code__none">
					{missing.map((member) => member.displayName).join(", ")}
				</p>
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					disabled={busy}
					onClick={() => void onAdd(missing.map((member) => member.steamId))}
					type="button"
				>
					Add my party
				</button>
			</div>
		</section>
	);
}

function AddFriends({ busy, listed, onAdd }: Readonly<AddProps>) {
	const { answer, reload, status } = usePartyFriends(true);
	const [query, setQuery] = useState("");
	const problem = answer?.problem ?? (status === "error" ? "error" : null);
	if (problem && !(answer && !answer.problem)) {
		return <FriendsTrouble onRetry={reload} problem={problem} />;
	}
	if (!answer) {
		return <FriendsWait />;
	}
	const friends = sortFriends(answer.friends, query);
	return (
		<>
			<h3 className="pt-friends__title">
				Steam friends<i>{answer.friends.length}</i>
			</h3>
			<label className="pt-search">
				<span className="sr-only">Search friends</span>
				<input
					autoComplete="off"
					className="rn-input"
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Search friends"
					type="search"
					value={query}
				/>
			</label>
			{friends.length > 0 ? (
				<ul className="pt-friend-list">
					{friends.map((friend) => (
						<PersonRow
							image={friend.image}
							key={friend.steamId}
							name={friend.displayName}
							note={FRIEND_STATUS_LABELS[friend.status]}
						>
							{listed.has(friend.steamId) ? (
								<span className="rn-tag rn-tag--paper">On the list</span>
							) : (
								<button
									aria-label={`Add ${friend.displayName}`}
									className="rn-btn rn-btn--sm rn-btn--go"
									disabled={busy}
									onClick={() => void onAdd([friend.steamId])}
									type="button"
								>
									Add
								</button>
							)}
						</PersonRow>
					))}
				</ul>
			) : (
				<p className="pt-quiet">
					{query.trim() ? "No friend by that name." : "No Steam friends to show."}
				</p>
			)}
		</>
	);
}

export function AddMercsSheet({
	onAdd,
	onClose,
	...props
}: Readonly<AddProps & { onClose: () => void }>) {
	const [refusal, setRefusal] = useState<string | null>(null);
	/** The party and friends buttons have no line of their own for this. */
	const add = async (steamIds: string[]) => {
		const error = await onAdd(steamIds);
		setRefusal(error);
		return error;
	};
	return (
		<PartySheet className="pt-friends" label="Add mercs" onClose={onClose}>
			<SheetHead label="Private server" onClose={onClose}>
				Add mercs
			</SheetHead>
			{refusal ? (
				<p className="pt-join__error" role="alert">
					{refusal}
				</p>
			) : null}
			<AddParty {...props} onAdd={add} />
			<AddById
				{...props}
				onAdd={(steamIds) => {
					setRefusal(null);
					return onAdd(steamIds);
				}}
			/>
			<AddFriends {...props} onAdd={add} />
		</PartySheet>
	);
}
