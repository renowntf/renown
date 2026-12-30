"use client";

// What a contract pays, as TF2 shows it: each thing with its own picture and
// its own name, an item's name in the colour of its grade. One set of
// pictures and words for every place: the tear-off stub of a contract slip
// (SlipPay), a row of chips (RewardChips) and the tiles of the ConTracker
// (contracker-prizes.tsx). Data: contract-prizes.ts. Styles:
// styles/rotation/reward-chip.css and styles/play/contract-slips.css.

import dynamic from "next/dynamic";
import type { CSSProperties, ReactNode } from "react";

import { QUALITY_INK } from "../cosmetics/types";
import { warmLater } from "../shell/warm-later";
import { BAR_ART, BarAmount, barsShort } from "../tf-backpack-art";
import {
	type ContractPay,
	type ContractPrize,
	leadPrize,
	rewardPrizes,
} from "./contract-prizes";
import { qualityKind } from "./locker-view-items";
import { Medal } from "./medal";
import {
	COSMETIC_ART_KINDS,
	formatNumber,
	ITEM_ART,
	MVM_CASH_IMAGE_URL,
} from "./shared";

export function prizeKey(prize: ContractPrize): string {
	switch (prize.kind) {
		case "item":
			return `item-${prize.item.id}`;
		case "medal":
			return `medal-${prize.badge}`;
		case "named":
			return `named-${prize.name}`;
		default:
			return prize.kind;
	}
}

/** The painted icon nearest to an item the catalog does not know. */
function namedArt(name: string, title: boolean): string {
	const words = name.toLowerCase();
	const kind = title
		? "title"
		: (COSMETIC_ART_KINDS.find((entry) => words.includes(entry)) ??
			(words.includes("flare") ? "trail" : "season-pass"));
	return `${ITEM_ART}/${kind}.webp`;
}

/** An item's place while its picture loads. */
function ItemPlace() {
	return <span aria-hidden="true" className="lk-art" />;
}

// Few contracts pay an item, and the pictures of items are a lot of code (a
// weapon sheen is drawn in 3D), so they are a chunk of their own. One the
// server draws comes with the page; else warm-later.ts fetches it after.
const RewardItemArt = dynamic(
	() => import("./contract-item-art").then((module) => module.RewardItemArt),
	{ loading: ItemPlace }
);

warmLater(() => import("./contract-item-art"));

/** The picture of one thing a contract pays. */
export function PrizeArt({ prize }: { prize: ContractPrize }) {
	switch (prize.kind) {
		case "item":
			return <RewardItemArt item={prize.item} />;
		case "medal":
			return <Medal badge={prize.badge} />;
		default: {
			let art = BAR_ART;
			if (prize.kind === "xp") {
				art = MVM_CASH_IMAGE_URL;
			} else if (prize.kind === "named") {
				art = namedArt(prize.name, prize.title);
			}
			return (
				// biome-ignore lint/performance/noImgElement: small local icon
				<img alt="" className="rn-medal" height={64} src={art} width={64} />
			);
		}
	}
}

/** Its name, the line under it, and the colour of an item's grade. */
export function prizeWords(prize: ContractPrize): {
	ink?: string;
	line?: string;
	name: string;
} {
	switch (prize.kind) {
		case "xp":
			return { name: `+${formatNumber(prize.amount)} XP` };
		case "bars":
			// The picture says Australium; the name keeps to one line.
			return { name: barsShort(prize.amount) };
		case "item":
			return {
				ink: QUALITY_INK[prize.item.quality],
				line: qualityKind(prize.item),
				name: prize.item.name,
			};
		case "named":
			return { line: prize.title ? "Title" : undefined, name: prize.name };
		default:
			return { line: "Medal", name: prize.badge };
	}
}

/** The grade colour as the variable every reward style reads. */
export function inkStyle(ink: string | undefined): CSSProperties | undefined {
	return ink ? ({ "--rw-ink": ink } as CSSProperties) : undefined;
}

/** One reward on a small dark plate: its picture, its name, what it is. */
export function RewardChip({
	art,
	ink,
	line,
	name,
}: {
	art: ReactNode;
	/** The colour of the item's grade (QUALITY_INK). */
	ink?: string;
	line?: string;
	name: string;
}) {
	return (
		<li className="rw-chip" style={inkStyle(ink)}>
			<span aria-hidden="true" className="rw-chip__art">
				{art}
			</span>
			<b>
				{name}
				{line ? <small>{line}</small> : null}
			</b>
		</li>
	);
}

/** Everything a contract pays, one chip a thing. */
export function RewardChips({
	children,
	prizes,
}: {
	/** More chips after the contract's own (RewardChip). */
	children?: ReactNode;
	prizes: readonly ContractPrize[];
}) {
	return (
		<ul aria-label="Pays" className="rw-chips">
			{prizes.map((prize) => (
				<RewardChip
					art={<PrizeArt prize={prize} />}
					key={prizeKey(prize)}
					{...prizeWords(prize)}
				/>
			))}
			{children}
		</ul>
	);
}

/** What comes along with the stub's large reward, small under its name. */
function AlsoPays({ prize }: { prize: ContractPrize }) {
	if (prize.kind === "bars") {
		return <BarAmount amount={prize.amount} />;
	}
	const { name } = prizeWords(prize);
	return (
		<span className="rn-slip__mini" title={name}>
			<span aria-hidden="true">
				<PrizeArt prize={prize} />
			</span>
			<span className={prize.kind === "xp" ? undefined : "sr-only"}>
				{name}
			</span>
		</span>
	);
}

/**
 * The tear-off stub of a contract slip: the picture and the name of its best
 * reward, and the rest of the pay small under it.
 */
export function SlipPay({
	bars = 0,
	reward,
}: {
	/** The Australium bars the contract pays (contractBars). */
	bars?: number;
	reward: ContractPay;
}) {
	const { lead, rest } = leadPrize(rewardPrizes(reward, bars));
	if (!lead) {
		return null;
	}
	const { ink, name } = prizeWords(lead);
	return (
		<span className="rn-slip__pay rn-slip__pay--art">
			{lead.kind === "item" ? (
				<span aria-hidden="true" className="rn-medal rn-slip__slot">
					<PrizeArt prize={lead} />
				</span>
			) : (
				<PrizeArt prize={lead} />
			)}
			<em data-grade={ink ? "" : undefined} style={inkStyle(ink)}>
				{name}
			</em>
			{rest.length > 0 ? (
				<span className="rn-slip__also">
					{rest.map((prize) => (
						<AlsoPays key={prizeKey(prize)} prize={prize} />
					))}
				</span>
			) : null}
		</span>
	);
}