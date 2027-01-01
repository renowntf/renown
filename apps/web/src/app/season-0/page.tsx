import { MVM_MISSIONS, PLAYLISTS } from "@renown/game-data";
import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";

import { JoinSteps, PlayOrEnlistLink } from "@/components/enlist-cta";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { PlaySeedProvider } from "@/components/play-seed";
import { ChargedPart } from "@/components/season-0/charged-part";
import { GhostTown } from "@/components/season-0/ghost-town";
import { PartNav } from "@/components/season-0/part-nav";
import { MEDALS, NAV_PARTS, NUMBERS } from "@/components/season-0/season-facts";
import { SeasonHero } from "@/components/season-0/season-hero";
import { SeasonNotes } from "@/components/season-0/season-notes";
import { Broadcast } from "@/components/season-0/season-part";
import {
	CollectPart,
	CommunityPart,
	DebriefPart,
	EarnedPart,
	LoadoutPart,
} from "@/components/season-0/season-parts-loot";
import {
	ContractsPart,
	ExtractionPart,
	MapPart,
	PlaylistsPart,
	SquadPart,
} from "@/components/season-0/season-parts-play";
import {
	SEASON_UPDATE,
	SEASON_UPDATE_TITLE,
} from "@/components/season-0/season-update";
import { SeasonVersus } from "@/components/season-0/season-versus";
import { SmissmasPart } from "@/components/season-0/smissmas-part";
import { ShareBar } from "@/components/share-bar";

import "../../styles/update.css";
import "../../styles/update-more.css";
import "../../styles/update-tour.css";
import "../../styles/mode-plan.css";
import { readGateSeed } from "@/lib/play-seed-server";
import { PLAYLIST_COUNT_WORD, pageMeta } from "@/lib/site";

// The Renown Major Update: The Foundry, its own page (the words are in
// season-update.ts), in the shape of Valve's own TF2 update
// minisites: a painted header, a memo that says what this is, numbered parts
// with art, a case of new items, and the full list of changes at the end.
//
// Each part lives in components/season-0: the header (season-hero.tsx), the
// changes (season-versus.tsx), the parts (season-parts-play.tsx,
// charged-part.tsx and season-parts-loot.tsx), Ghost Town, Smissmas and the notes. Their words
// and numbers are in season-facts.ts.

export const metadata: Metadata = pageMeta({
	description: `${SEASON_UPDATE_TITLE}. Co-op Mann vs. Machine for Team Fortress 2, with ${PLAYLIST_COUNT_WORD} playlists, contracts, medals and a season to climb.`,
	path: "/season-0",
	siteCard: false,
	title: SEASON_UPDATE_TITLE,
});

function SeasonZero() {
	return (
		<main className="s0">
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: SEASON_UPDATE.name, path: "/season-0" },
				]}
			/>
			<SeasonHero />

			<PartNav parts={NAV_PARTS} />

			<div className="s0-page">
				{/* ---------- The hook: what Renown is, in two lines ---------- */}
				{/* ---------- Smissmas: only while the season wears it ---------- */}
				<SmissmasPart />

				<section aria-label="What Renown is" className="s0-hook" id="memo">
					<p className="s0-hook__lead">
						The robots are back,
						<br />
						and this time it <mark className="s0-mark">counts</mark>.
					</p>
					<p className="s0-hook__sum">
						Co-op Mann vs. Machine with seasons: {PLAYLIST_COUNT_WORD}{" "}
						playlists, up to ten mercs, graves instead of respawn timers,
						credits that count as XP and 18 medals to earn. Free, in the TF2 you
						already have.
					</p>
				</section>

				{/* ---------- By the numbers ---------- */}
				{/* One grid item, so the share bar sits right under the numbers
				    and not in a row of its own with the page's wide gap. */}
				<div>
					<ul
						aria-label={`${SEASON_UPDATE.name} by the numbers`}
						className="s0-numbers"
					>
						{NUMBERS.map(([value, label, note]) => (
							<li key={label}>
								<b>{value}</b>
								<span>{label}</span>
								<small>{note}</small>
							</li>
						))}
					</ul>

					<ShareBar
						className="sh-spot--season"
						path="/season-0"
						text={`${SEASON_UPDATE_TITLE}. Co-op Mann vs. Machine for TF2 with ${PLAYLISTS.length} playlists, ${MVM_MISSIONS.length} missions and ${MEDALS.length} medals to earn. Free, in the TF2 you already have. #TF2`}
						title={SEASON_UPDATE_TITLE}
					/>
				</div>

				<SeasonVersus />

				<Broadcast
					lines={[
						"FOUNDRY LINE THREE IS ONLINE. OUTPUT: FOUR THOUSAND UNITS A DAY.",
						"DESTINATION: THE BADLANDS.",
						"MERCENARY RESISTANCE IS ESTIMATED AT: NEGLIGIBLE.",
					]}
					stamp="Day 1"
				/>

				<PlaylistsPart />

				{/* ---------- Also this season: Ghost Town ---------- */}
				<GhostTown />

				<SquadPart />

				<Broadcast
					lines={[
						"UPDATE. THE MERCENARIES NOW ARRIVE IN GROUPS.",
						"THIS IS UNFAIR. A COMPLAINT HAS BEEN FILED.",
					]}
					stamp="Day 9"
				/>

				<ContractsPart />

				<MapPart />

				<ExtractionPart />

				<ChargedPart />

				<LoadoutPart />

				<Broadcast
					lines={[
						"UNIT LOSSES EXCEED ALL PROJECTIONS.",
						"THE MERCENARIES ARE KEEPING SCORE. THEY HAVE MEDALS FOR IT.",
						"RECOMMENDATION: TAKE AWAY THEIR MEDALS.",
					]}
					stamp="Day 23"
				/>

				<DebriefPart />

				<CollectPart />

				<EarnedPart />

				<CommunityPart />

				{/* ---------- How to play ---------- */}
				<section aria-labelledby="join-title" className="s0-join">
					<h2 id="join-title">Report for duty</h2>
					{/* Before the servers open, these enlist; after, they play. */}
					<JoinSteps />
					<PlayOrEnlistLink
						className="s0-btn s0-btn--go s0-btn--big"
						enlistLabel="Enlist for Renown"
						playLabel="Play Renown"
					/>
				</section>

				<SeasonNotes />

				<footer className="s0-foot">
					<Image
						alt=""
						height={64}
						src="/assets/renown/logo/rosette-round-192.png"
						width={64}
					/>
					<p>
						Renown is not affiliated with Valve Corporation. Team Fortress, the
						Team Fortress logo and all related art are trademarks of Valve
						Corporation.
					</p>
				</footer>
			</div>
		</main>
	);
}

// Drawn on each request, so the first HTML knows whether the servers are open.
export default async function SeasonZeroPage() {
	await connection();
	return (
		<PlaySeedProvider seed={await readGateSeed()}>
			<SeasonZero />
		</PlaySeedProvider>
	);
}
