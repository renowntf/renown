// Season 0 page: what the debrief's crates hold, with the real art and the
// real rarity of each kind of drop (portal/run-debrief-looks.ts: a spell is
// ultra rare, a Commando or Elite token rare). No example loot row (A-04,
// audit of 7 Dec 2026): the real one plays at the end of a run.

import Image from "next/image";
import type { CSSProperties } from "react";

interface Kind {
	image: string;
	/** A light quality colour (Unique yellow) takes dark text on its tag. */
	light?: boolean;
	name: string;
	rarity: "Common" | "Rare" | "Ultra rare";
	tone: string;
}

const KINDS: readonly Kind[] = [
	{
		image: "/assets/renown/items/token-soldier-mercenary.webp",
		name: "Freelance and Mercenary tokens",
		rarity: "Common",
		tone: "#4b69ff",
	},
	{
		image: "/assets/renown/currency/australium-bar.png",
		light: true,
		name: "Australium bars",
		rarity: "Common",
		tone: "var(--q-unique)",
	},
	{
		image: "/assets/renown/items/token-soldier-elite.webp",
		name: "Commando and Elite tokens",
		rarity: "Rare",
		tone: "#eb4b4b",
	},
	{
		image: "/assets/renown/items/spell-meteor-shower.webp",
		name: "Spells",
		rarity: "Ultra rare",
		tone: "var(--q-unusual)",
	},
];

export function CrateContents() {
	return (
		<ul aria-label="What a crate can hold" className="s0-haul">
			{KINDS.map((kind) => (
				<li
					data-light={kind.light ? "" : undefined}
					data-rarity={kind.rarity}
					key={kind.name}
					style={{ "--quality": kind.tone } as CSSProperties}
				>
					<Image alt="" height={80} src={kind.image} unoptimized width={80} />
					<b>{kind.name}</b>
					<small>{kind.rarity}</small>
				</li>
			))}
		</ul>
	);
}
