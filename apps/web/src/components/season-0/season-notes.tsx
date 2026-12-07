// The full list of changes at the foot of the season update page, in the
// shape of Valve's own update notes. Only what is live today, counted from
// the game data where it can be (R-08, audit of 7 Dec 2026).

import { SEASON_CONTRACTS } from "@renown/game-data";

import { PLAYLIST_COUNT_WORD, playlistNames } from "@/lib/site";
import { communityMapsOfSeason } from "./season-community";

const COMMUNITY_MAPS = communityMapsOfSeason();

/** The patch notes, folded. */
export function SeasonNotes() {
	return (
		<details className="s0-notes">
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
					<li>
						Added {SEASON_CONTRACTS.length} season contracts, each paying a
						medal.
					</li>
					<li>
						Added class and weapon tokens in four tiers that extend Upgrade
						Station limits.
					</li>
					<li>
						Added spell books on every map, with one spell equipped at a time.
					</li>
					<li>
						Added five-star records for missions and waves. Stars become ducks
						for the Duck Pass.
					</li>
					<li>
						Added extraction to Expeditions: a haul, a RED Teleporter every
						three waves, and something to lose.
					</li>
					<li>
						Added parties with your Steam friends, up to six, and a group queue
						over the missions you pick.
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
						New Store: the Mann Co. Catalog of paints, titles, hats and effects,
						paid with the metal you earn.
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
