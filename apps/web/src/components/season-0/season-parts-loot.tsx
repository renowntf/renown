// Parts 6 to 10 of the season update page: what a match leaves you with.
// The loadout, the loot, the Collector's Book, Australium bars, and the
// community maps.
// Only what is live: no "coming later" notes (R-08, audit of 7 Dec 2026).

import { BAR_EARNINGS } from "@renown/game-data";
import Image from "next/image";

import { BarAmount, TfBar } from "../tf-backpack-art";
import { CrateContents } from "./crate-demo";
import { communityMapsOfSeason } from "./season-community";
import { MEDALS, SPELLS } from "./season-facts";
import { Part } from "./season-part";
import { TokenLadder } from "./token-craft";

/** What play pays in bars, smallest first (game-data BAR_EARNINGS). */
const BAR_PAYS: readonly (readonly [string, number])[] = [
	["A cleared wave", BAR_EARNINGS.wave],
	["A daily contract", BAR_EARNINGS.dailyContract],
	["A weekly contract", BAR_EARNINGS.weeklyContract],
	["A 5-star clear", BAR_EARNINGS.fiveStarClear],
];

/** Part 7: tokens, crafting and spells. */
export function LoadoutPart() {
	return (
		<Part
			id="loadout"
			kicker="Robots drop tokens. Tokens make your merc stronger, for good."
			mark="upgraded"
			number={7}
			title="The loadout, upgraded"
			world="steel"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					Robots drop class and weapon tokens. Craft them up four tiers to push
					the Upgrade Station past stock limits.
				</p>
			</div>
			<TokenLadder />
			<div className="s0-copy s0-copy--wide">
				<p>And spells bought with Australium bars. Equip one at a time.</p>
			</div>
			<ul className="s0-spells">
				{SPELLS.map(([id, name]) => (
					<li key={id}>
						<Image
							alt=""
							height={72}
							src={`/assets/renown/items/spell-${id}.webp`}
							width={72}
						/>
						<span>{name}</span>
					</li>
				))}
			</ul>
		</Part>
	);
}

/** Part 8: the debrief, and what its crates hold. */
export function DebriefPart() {
	return (
		<Part
			id="debrief"
			kicker="Mission complete. Now open the crates."
			mark="Loot"
			number={8}
			title="Loot for the whole squad"
			world="night"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					Every merc's loot, crate by crate. Meet the squad's <b>objectives</b>{" "}
					for extra rolls; a first clear doubles the <b>bonus</b>. Each crate
					holds one of these.
				</p>
			</div>
			<CrateContents />
		</Part>
	);
}

/** Part 9: the Collector's Book. */
export function CollectPart() {
	return (
		<Part
			id="book"
			kicker="A place for everything you earn."
			mark="Collect"
			number={9}
			title="Collect them all"
			world="olive"
		>
			<div className="s0-collect">
				<figure className="s0-binder">
					<div className="s0-binder__page">
						<p className="s0-binder__chapter">Chapter 1 · Medals</p>
						<ul>
							{MEDALS.slice(0, 8).map(([id, name], index) => (
								<li data-owned={index % 3 !== 2} key={id}>
									<Image
										alt=""
										height={72}
										src={`/assets/renown/medals/${id}.webp`}
										width={72}
									/>
									<small>{index % 3 === 2 ? `No. ${index + 1}` : name}</small>
								</li>
							))}
						</ul>
					</div>
					<figcaption>
						<b>The Collector's Book.</b> Every medal, spell and token has a
						mount waiting for it, and a filled chapter gets its seal. It lives
						on the Items page, next to your backpack.
					</figcaption>
				</figure>
			</div>
		</Part>
	);
}

/** Part 10: Australium bars, earned and never bought. */
export function EarnedPart() {
	return (
		<Part
			id="earned"
			kicker="No store full of shortcuts. No real money. Just Australium bars."
			mark="Earned"
			number={10}
			title="Earned, not bought"
			world="iron"
		>
			<div className="s0-split s0-split--stack">
				<div className="s0-copy">
					<p>
						Contracts, waves and hauls pay out in <b>Australium bars</b>. Bars
						buy paints, hats and profile card looks. None of it touches combat,
						and none of it is sold for money.
					</p>
				</div>
				<div className="s0-bars">
					<TfBar className="s0-bars__pic" />
					{BAR_PAYS.map(([what, bars]) => (
						<span className="s0-bars__pay" key={what}>
							{what}
							<BarAmount amount={bars} />
						</span>
					))}
					<p>One currency, always in whole bars.</p>
				</div>
			</div>
		</Part>
	);
}

/** Part 11: community maps and their stamps. */
export function CommunityPart() {
	return (
		<Part
			id="community"
			kicker="The best MvM maps were never Valve's. Now their makers get the credit."
			mark="stamps"
			number={11}
			title="Community maps and stamps"
			world="moss"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					The best Workshop MvM maps join the rotation, makers named. Clear one
					and its <b>Map Stamp</b> goes in your book.
				</p>
			</div>
			<ul aria-label="The community maps this season" className="s0-stamps">
				{communityMapsOfSeason().map((map) => (
					<li key={map.id}>
						<Image alt="" height={180} src={map.image} width={240} />
						<span>{map.label}</span>
					</li>
				))}
			</ul>
		</Part>
	);
}
