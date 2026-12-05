// Parts 6 to 10 of the Season 0 page: what a match leaves you with. The
// loadout, the loot, the Collector's Book and trading, metal, and the
// community maps.

import Image from "next/image";

import { type MetalKind, TfMetal } from "../tf-backpack-art";
import { CrateDemo } from "./crate-demo";
import { MEDALS, SPELLS } from "./season-facts";
import { Part } from "./season-part";
import { TokenCraft } from "./token-craft";

/** TF2's three metals, smallest first, as the game's icons. */
const METAL_TIERS: readonly (readonly [MetalKind, string])[] = [
	["scrap", "Scrap"],
	["reclaimed", "Reclaimed"],
	["refined", "Refined"],
];

/** Part 6: tokens, crafting and spells. */
export function LoadoutPart() {
	return (
		<Part
			id="loadout"
			kicker="Robots drop tokens. Tokens make your merc stronger, for good."
			mark="upgraded"
			number={6}
			title="The loadout, upgraded"
			world="steel"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					Robots drop class and weapon tokens. Craft them up four tiers to push
					the Upgrade Station past stock limits. Try it:
				</p>
			</div>
			<TokenCraft />
			<div className="s0-copy s0-copy--wide">
				<p>And a spell book on every map. Equip one at a time.</p>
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

/** Part 7: the debrief, with the crate demo. */
export function DebriefPart() {
	return (
		<Part
			id="debrief"
			kicker="Mission complete. Now open the crates."
			mark="Loot"
			number={7}
			title="Loot for the whole squad"
			world="night"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					Every merc's loot, crate by crate. Meet the squad's <b>objectives</b>{" "}
					for extra rolls; a first clear doubles the <b>bonus</b>.
				</p>
			</div>
			<CrateDemo />
			<p className="s0-demo-note">
				Try it: example loot.{" "}
				<span className="s0-note">Comes with the first servers</span>
			</p>
		</Part>
	);
}

/** Part 8: the Collector's Book and trading. */
export function CollectPart() {
	return (
		<Part
			id="book"
			kicker="A place for everything you earn, and a way to swap the spares."
			mark="trade"
			number={8}
			title="Collect and trade"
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
				<figure className="s0-waybill">
					<div className="s0-waybill__slip">
						<p className="s0-waybill__no">
							Offer No. 0043 <span>From Example Heavy</span>
						</p>
						<p className="s0-waybill__msg">
							&ldquo;Need Freelance tokens to craft up. Fair?&rdquo;
						</p>
						<div className="s0-waybill__load is-give">
							<span>You give</span>
							<Image
								alt="Soldier Freelance tokens"
								height={56}
								src="/assets/renown/items/token-soldier-freelance.webp"
								width={56}
							/>
							<Image
								alt="Heavy Freelance tokens"
								height={56}
								src="/assets/renown/items/token-heavy-freelance.webp"
								width={56}
							/>
						</div>
						<div className="s0-waybill__load is-get">
							<span>You get</span>
							<Image
								alt="A Soldier Mercenary token"
								height={56}
								src="/assets/renown/items/token-soldier-mercenary.webp"
								width={56}
							/>
						</div>
						<span className="s0-waybill__stamp">Accepted</span>
					</div>
					<figcaption>
						<b>Trading.</b> Send a trade offer the Steam way, or meet at the
						counter and trade live. Item for item: there is no money in it.{" "}
						<span className="s0-note">Coming later in Season 0</span>
					</figcaption>
				</figure>
			</div>
		</Part>
	);
}

/** Part 9: metal, earned and never bought. */
export function EarnedPart() {
	return (
		<Part
			id="earned"
			kicker="No store full of shortcuts. No real money. Just metal."
			mark="Earned"
			number={9}
			title="Earned, not bought"
			world="iron"
		>
			<div className="s0-split">
				<div className="s0-copy">
					<p>
						Contracts, waves and hauls pay out in <b>metal</b>. Metal buys
						paints, titles, hats and effects. None of it touches combat, and
						none of it is sold for money.
					</p>
					<p className="s0-note">Coming later in Season 0.</p>
				</div>
				<div className="s0-metal">
					{METAL_TIERS.map(([kind, name]) => (
						<span className="s0-metal__bar" key={kind}>
							<TfMetal className="s0-metal__pic" kind={kind} />
							{name}
						</span>
					))}
					<p>3 Scrap make a Reclaimed. 3 Reclaimed make a Refined.</p>
				</div>
			</div>
		</Part>
	);
}

/** Part 10: community maps and their stamps. */
export function CommunityPart() {
	return (
		<Part
			id="community"
			kicker="The best MvM maps were never Valve's. Now their makers get the credit."
			mark="stamps"
			number={10}
			title="Community maps and stamps"
			world="moss"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					The best Workshop MvM maps join the rotation, makers named. Clear one
					and its <b>Map Stamp</b> goes in your book.
				</p>
			</div>
			<ul aria-label="Some of the community maps" className="s0-stamps">
				{[
					["mvm_metro_rc4", "Metro"],
					["mvm_downtown_final4b", "Downtown"],
					["mvm_giza_b7", "Giza"],
					["mvm_waterfront_rc4", "Waterfront"],
					["mvm_sequoia_rc8", "Sequoia"],
				].map(([file, label]) => (
					<li key={file}>
						<Image
							alt=""
							height={180}
							src={`/assets/maps/workshop/${file}.jpg`}
							width={240}
						/>
						<span>{label}</span>
					</li>
				))}
			</ul>
			<p className="s0-demo-note">
				<span className="s0-note">Coming later in Season 0</span>
			</p>
		</Part>
	);
}
