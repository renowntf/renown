// The full list of changes at the foot of the season update page, in the
// shape of Valve's own update notes. A line stays only when its feature is
// in the shipped plugin, API and site and works for a player while a server
// is up; whether servers are up is said once, by the status line (R-08 and
// brief 2 of the audit of 7 Dec 2026).

import { PLAYLIST_COUNT_WORD, playlistNames } from "@/lib/site";
import { communityMapsOfSeason } from "./season-community";

const COMMUNITY_MAPS = communityMapsOfSeason();

/** The patch notes, folded. */
export function SeasonNotes() {
	return (
		<details className="s0-notes motion-details">
			<summary>The full list of changes</summary>
			<div className="s0-notes__body">
				<h3>Gameplay</h3>
				<ul>
					<li>
						Added {PLAYLIST_COUNT_WORD} playlists on one schedule:{" "}
						{playlistNames()}.
					</li>
					<li>
						Added the No Respawns modifier: downed mercs come back only through
						a grave revive.
					</li>
					<li>
						Every MvM credit picked up is Renown XP for the merc who picked it
						up.
					</li>
					<li>
						Added season and career levels on TF2's Casual curve, with Casual
						badge shells.
					</li>
					<li>Added class and weapon tokens in four tiers that robots drop.</li>
					<li>
						Added spell pickups on every map: each one is a spell token for the
						Collector's Book.
					</li>
					<li>Added five-star records for missions and waves.</li>
					<li>
						Added extraction to Expeditions: a haul, a RED Teleporter every
						three waves, and something to lose.
					</li>
					<li>
						Added parties with your Steam friends and a group queue over the
						missions you pick.
					</li>
					{COMMUNITY_MAPS.length > 0 ? (
						<li>
							Added {COMMUNITY_MAPS.length} community Workshop maps to the
							rotation: {COMMUNITY_MAPS.map((map) => map.label).join(", ")}.
						</li>
					) : null}
				</ul>
				<h3>The website</h3>
				<ul>
					<li>
						New Play page: a painted field map of the Badlands, this rotation as
						postcards, and a live board while you are in a match.
					</li>
					<li>New Contracts page with filters, sorting and painted medals.</li>
					<li>New Items backpack with TF2-style info boxes.</li>
					<li>
						New Store: the Mann Co. Catalog of paints, hats and profile card
						looks, paid with the Australium bars you earn.
					</li>
					<li>
						New Collector's Book on the Items page: a mount for every medal,
						spell and token, and a seal for every filled chapter.
					</li>
					<li>
						New Enlist page: sign in with Steam or an email to hold your place
						and get a recruit number.
					</li>
					<li>
						Added TF2's own sounds for menus, the backpack, contracts and the
						live board. One click turns them off.
					</li>
					<li>
						The site works offline with what it last saw, and installs as an
						app.
					</li>
					<li>New Renown logo.</li>
				</ul>
			</div>
		</details>
	);
}
