"use client";

// The reward box on a contract's card (contracker-nest.tsx), as the game's
// backpack shows items: each thing the contract pays on a tile of its own,
// its picture over its name. XP is TF2's MvM cash, bars the Australium bar,
// an item its backpack art and a badge its medal. Data: contract-prizes.ts.
// Styles: styles/rotation/contracker-folders.css.

import type { CSSProperties } from "react";

import { QUALITY_INK } from "../cosmetics/types";
import { BAR_ART, barsShort } from "../tf-backpack-art";
import type { ContractPrize } from "./contract-prizes";
import { ItemArt } from "./locker-view-art";
import { Medal } from "./medal";
import { formatNumber, MVM_CASH_IMAGE_URL } from "./shared";

function prizeKey(prize: ContractPrize): string {
	switch (prize.kind) {
		case "item":
			return `item-${prize.item.id}`;
		case "medal":
			return `medal-${prize.badge}`;
		default:
			return prize.kind;
	}
}

function PrizeArt({ prize }: { prize: ContractPrize }) {
	switch (prize.kind) {
		case "xp":
			return (
				// biome-ignore lint/performance/noImgElement: small local icon
				<img alt="" height={64} src={MVM_CASH_IMAGE_URL} width={64} />
			);
		case "bars":
			return (
				// biome-ignore lint/performance/noImgElement: small local icon
				<img alt="" height={64} src={BAR_ART} width={64} />
			);
		case "item":
			return <ItemArt item={prize.item} />;
		default:
			return <Medal badge={prize.badge} />;
	}
}

function PrizeName({ prize }: { prize: ContractPrize }) {
	switch (prize.kind) {
		case "xp":
			return <b>+{formatNumber(prize.amount)} XP</b>;
		case "bars":
			// The picture says Australium; the name keeps to one line.
			return <b>{barsShort(prize.amount)}</b>;
		case "item":
			return (
				<b
					style={
						{ "--ct-ink": QUALITY_INK[prize.item.quality] } as CSSProperties
					}
				>
					{prize.item.name}
				</b>
			);
		default:
			return (
				<b>
					{prize.badge}
					<small>Medal</small>
				</b>
			);
	}
}

/** What the contract pays, one tile a thing. */
export function PrizeTiles({ prizes }: { prizes: readonly ContractPrize[] }) {
	return (
		<ul className="ct-prizes" data-count={prizes.length}>
			{prizes.map((prize) => (
				<li className="ct-prize" data-kind={prize.kind} key={prizeKey(prize)}>
					<span aria-hidden="true" className="ct-prize__art">
						<PrizeArt prize={prize} />
					</span>
					<PrizeName prize={prize} />
				</li>
			))}
		</ul>
	);
}
