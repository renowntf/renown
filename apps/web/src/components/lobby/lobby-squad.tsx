"use client";

// The middle of the home lobby: your merc and your party, standing on the
// deck in front of the map you are about to deploy to. Over their heads, the
// party line with Invite, and Join with code while you are on your own; each
// merc's name tag hangs over their head and moves with it (squad-lineup,
// lineup-heads).

import {
	BIG_SQUAD_TEAM_SIZE,
	capacityNote,
	STOCK_TEAM_SIZE,
} from "@renown/game-data";

import { partyRoom } from "../portal/party-room";
import { SquadLineup } from "../squad/squad-lineup";
import type { PartyState } from "../use-party";
import { lobbyOpenPlaces, soloMerc } from "./lobby-data";

export function LobbySquad({
	party,
	you,
}: {
	/** The party, once the API has it for a merc signed in with Steam. */
	party: PartyState | null;
	/** The signed-in merc; null for a guest. */
	you: { image: string | null; name: string } | null;
}) {
	const status = party?.status ?? null;
	if (!(party && status)) {
		return (
			<section aria-label="Your merc" className="lb-squad">
				<SquadLineup
					hero
					label="Your merc in the lobby"
					mercs={[soloMerc(you)]}
					variant="party"
				/>
			</section>
		);
	}
	const room = partyRoom(status, party);
	const inParty = status.party !== null && status.party.members.length > 1;
	const places = lobbyOpenPlaces(room.open, room.mercs.length);
	// The plus over an empty plate is the Invite button. The button up here
	// stays only while none of them can invite (in the queue), so nothing is
	// said twice.
	const platesInvite = places.some((place) => place.onInvite);
	// "1 of 10": the team of what the party queues for and, with no one
	// mission picked, what that number is (party-size.ts of game-data). The
	// Big Squad tag is for 7 to 10; an Expeditions drop-in of 32 is no squad.
	const note = status.capacity ? capacityNote(status.capacity) : null;
	return (
		<section aria-label="Your party" className="lb-squad">
			<div className="lb-squad__head">
				<p className="lb-squad__title">
					{inParty ? "Party" : "Solo"}
					<small>
						{room.members.length} of {room.seats}
						<span> mercs</span>
						{note ? <span>, {note}</span> : null}
						{room.hiddenInvites > 0
							? ` · ${room.hiddenInvites} more invited`
							: ""}
					</small>
					{room.seats > STOCK_TEAM_SIZE &&
					room.seats <= BIG_SQUAD_TEAM_SIZE ? (
						<span className="pt-bigtag">Big Squad</span>
					) : null}
				</p>
				{platesInvite ? null : (
					<button
						className="rn-btn rn-btn--sm rn-btn--blu lb-squad__invite"
						onClick={() => party.openPanel("friends")}
						type="button"
					>
						Invite friends
					</button>
				)}
				{inParty ? (
					<button
						className="rn-btn rn-btn--sm"
						disabled={party.busy("leave")}
						onClick={() => void party.leave()}
						type="button"
					>
						Leave
					</button>
				) : null}
				{/* On your own and not queued, a friend's party is one code away
				 * (portal/party-codes.tsx). */}
				{inParty || status.queue ? null : (
					<button
						aria-label="Join with code"
						className="rn-btn rn-btn--sm lb-squad__join"
						data-testid="party-join-open"
						onClick={() => party.openPanel("join")}
						type="button"
					>
						{/* One label, so the button's column never stacks the words
						 * (base/buttons.css). A phone's party line shares its row
						 * with Taunt: there it says Join (lobby.css). */}
						<span>
							Join<span className="lb-squad__join-more"> with code</span>
						</span>
					</button>
				)}
			</div>
			<SquadLineup
				caption={room.caption}
				hero
				label={
					room.variant === "lobby"
						? "Your squad in the queue"
						: "Your squad in the lobby"
				}
				mercs={room.mercs}
				open={places}
				variant={room.variant}
			/>
		</section>
	);
}
