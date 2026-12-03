// The full list of changes at the foot of the Season 0 page, in the shape
// of Valve's own update notes.

import { PLAYLIST_COUNT_WORD, playlistNames } from "@/lib/site";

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
					<li>Added 18 season contracts, each paying a medal.</li>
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
						New Collector's Book on the Items page: a mount for every medal,
						spell and token, and a seal for every filled chapter.
					</li>
					<li>
						New Enlist page. The servers are not open yet: sign in with Steam or
						an email to hold your place and get a recruit number.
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
				<h3>Coming later in Season 0</h3>
				<ul>
					<li>
						Metal, the Mann Co. Catalog and cosmetics: paints, titles, avatar
						hats, unusual effects and poses.
					</li>
					<li>Community Workshop maps, Map Stamps and creator profiles.</li>
					<li>
						Parties with your Steam friends, and a group queue over the missions
						you pick, or only the ones nobody has cleared. A server starts for
						the squad when you queue.
					</li>
					<li>
						The mission debrief: squad objectives, a completion bonus that
						doubles on a first clear, and every merc's loot revealed crate by
						crate.
					</li>
					<li>Trade offers and live trading, item for item.</li>
					<li>3D mercs in the Loadout.</li>
				</ul>
			</div>
		</details>
	);
}
