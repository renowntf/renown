"use client";

// The pieces the trading post and the trade counter share: how a tradable
// item reads and looks, the item cell with its count and its info box, and a
// merc's face.

import type {
	PortalSnapshot,
	TradePlayer,
	TradeStack,
} from "@renown/game-data";
import { parseTradeItemId } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { sentenceCase } from "@/lib/sentence-case";

import { InfoTip, InfoTipButton } from "../info-tip";
import type { SoundId } from "../sound";
import { tokenArt } from "./shared";
import { type SlotTips, useSlotTip } from "./slot-tip";

export interface TradeItemInfo {
	detail: string;
	image: string;
	/** The grey line under the name: "Class token". */
	kind: string;
	label: string;
	sound: SoundId;
	/** The colour of the name and of the cell's rim: the token's tier. */
	tone: string;
}

/** What a trade item is, in the same words as the Collector's Book. */
export function describeTradeItem(
	itemId: string,
	snapshot: PortalSnapshot
): TradeItemInfo {
	const item = parseTradeItemId(itemId);
	if (!item) {
		return {
			detail: "",
			image: tokenArt(""),
			kind: "Item",
			label: "Unknown item",
			sound: "item-pick",
			tone: "var(--q-normal)",
		};
	}
	const tier = snapshot.tokenTiers.find((entry) => entry.id === item.tier);
	const tierLabel = tier?.label ?? sentenceCase(item.tier);
	const name = sentenceCase(item.identity);
	return {
		detail:
			item.kind === "class"
				? `${tierLabel} class upgrade tier for ${name}.`
				: `${tierLabel} upgrade tier for ${item.identity} weapons.`,
		image: tokenArt(item.tokenKey),
		kind: `${sentenceCase(item.kind)} token`,
		label: `${name} ${tierLabel} token`,
		sound: "item-token",
		tone: tier?.color ?? "var(--q-normal)",
	};
}

/** "3 tokens", "1 token", "nothing". */
export function countLine(stacks: readonly TradeStack[]): string {
	const total = stacks.reduce((sum, stack) => sum + stack.count, 0);
	if (total === 0) {
		return "nothing";
	}
	return `${total} token${total === 1 ? "" : "s"}`;
}

/** One more of an item on a side, up to what its owner holds. */
export function addToSide(
	side: readonly TradeStack[],
	itemId: string,
	amount: number,
	held: number
): readonly TradeStack[] {
	const now = side.find((stack) => stack.itemId === itemId)?.count ?? 0;
	const next = Math.min(held, now + amount);
	if (next <= now) {
		return side;
	}
	return now === 0
		? [...side, { count: next, itemId }]
		: side.map((stack) =>
				stack.itemId === itemId ? { count: next, itemId } : stack
			);
}

export function takeFromSide(
	side: readonly TradeStack[],
	itemId: string,
	amount: number
): readonly TradeStack[] {
	return side.flatMap((stack) => {
		if (stack.itemId !== itemId) {
			return [stack];
		}
		const left = stack.count - amount;
		return left > 0 ? [{ count: left, itemId }] : [];
	});
}

function quality(tone: string): CSSProperties {
	return { "--quality": tone } as CSSProperties;
}

/**
 * One item in a backpack cell, with how many. With `onPick` it is a button;
 * without, it only shows the item (a closed offer, the other merc's side).
 * With `tip` a pointer resting on it opens its info box, and on a touch
 * screen a small "i" beside it does, since a tap on the cell moves the item.
 */
export function TradeCell({
	count,
	dim = false,
	label,
	onPick,
	snapshot,
	stack,
	tip,
}: {
	/** Shown instead of the stack's own count, e.g. what is left to place. */
	count?: number;
	dim?: boolean;
	/** What a press does, for a screen reader: "Add", "Take back". */
	label?: string;
	onPick?: (itemId: string, many: boolean) => void;
	snapshot: PortalSnapshot;
	stack: TradeStack;
	tip?: SlotTips;
}) {
	const info = describeTradeItem(stack.itemId, snapshot);
	const shown = count ?? stack.count;
	const body: ReactNode = (
		<>
			<Image alt="" height={96} src={info.image} unoptimized width={96} />
			{shown > 1 || count !== undefined ? (
				<i className="tr-cell__count">x{shown}</i>
			) : null}
		</>
	);
	const more = tip ? (
		<InfoTipButton itemId={stack.itemId} label={info.label} tips={tip} />
	) : null;
	if (!onPick) {
		return (
			<span className="tr-slot">
				<span
					aria-label={`${stack.count} ${info.label}`}
					className="bp-cell tr-cell tr-cell--still"
					role="img"
					style={quality(info.tone)}
					title={`${info.label}${stack.count > 1 ? ` x${stack.count}` : ""}`}
				>
					{body}
				</span>
				{more}
			</span>
		);
	}
	return (
		<span className="tr-slot">
			<button
				aria-label={`${label ?? "Pick"} ${info.label}, ${shown} here`}
				className={`bp-cell tr-cell ${dim ? "is-spent" : ""}`}
				data-sound={dim ? "locked" : info.sound}
				disabled={dim}
				onBlur={tip?.hide}
				onClick={(event) => {
					// A tap moves the item: a box opened by its "i" goes with it.
					if ((event.nativeEvent as PointerEvent).pointerType !== "mouse") {
						tip?.hide();
					}
					onPick(stack.itemId, event.shiftKey);
				}}
				onFocus={(event) => {
					if (event.currentTarget.matches(":focus-visible")) {
						tip?.show(stack.itemId, event.currentTarget);
					}
				}}
				onPointerEnter={(event) => {
					if (event.pointerType !== "touch") {
						tip?.show(stack.itemId, event.currentTarget);
					}
				}}
				onPointerLeave={tip?.hide}
				style={quality(info.tone)}
				type="button"
			>
				{body}
			</button>
			{more}
		</span>
	);
}

/** The info box of a trade item: its name, kind and what it is for. */
export function TradeTip({
	snapshot,
	tips,
}: {
	snapshot: PortalSnapshot;
	tips: SlotTips;
}) {
	if (!tips.tip) {
		return null;
	}
	const info = describeTradeItem(tips.tip.id, snapshot);
	return (
		<InfoTip style={quality(info.tone)} tips={tips} title={info.label}>
			<span>{info.kind}</span>
			{info.detail ? <p>{info.detail}</p> : null}
		</InfoTip>
	);
}

/** A row of items that only shows them: an offer slip, a finished trade. */
export function StackRow({
	empty,
	snapshot,
	stacks,
}: {
	empty: string;
	snapshot: PortalSnapshot;
	stacks: readonly TradeStack[];
}) {
	// A finger cannot rest on a cell: each row has its own box for the "i".
	const tips = useSlotTip();
	if (stacks.length === 0) {
		return <p className="tr-none">{empty}</p>;
	}
	return (
		<div className="tr-cells">
			{stacks.map((stack) => (
				<TradeCell
					key={stack.itemId}
					snapshot={snapshot}
					stack={stack}
					tip={tips}
				/>
			))}
			<TradeTip snapshot={snapshot} tips={tips} />
		</div>
	);
}

/** A merc's Steam picture, or their initial on a team plate. */
export function Face({
	player,
	team = "blu",
}: {
	player: Pick<TradePlayer, "avatarUrl" | "displayName"> & { online?: boolean };
	team?: "blu" | "red";
}) {
	return (
		<span className={`tr-face tr-face--${team}`}>
			{player.avatarUrl ? (
				<Image
					alt=""
					height={44}
					src={player.avatarUrl}
					unoptimized
					width={44}
				/>
			) : (
				<b aria-hidden="true">{player.displayName.trim().charAt(0)}</b>
			)}
			{player.online === undefined ? null : (
				<i
					aria-label={player.online ? "Online" : "Offline"}
					className={player.online ? "is-on" : ""}
					role="img"
				/>
			)}
		</span>
	);
}

/** "2 hours ago", "in 13 days". Whole units, as a person would say it. */
export function timeAway(iso: string, now: number): string {
	const diff = Date.parse(iso) - now;
	const seconds = Math.abs(diff) / 1000;
	let amount: string;
	if (seconds < 90) {
		amount = "a minute";
	} else if (seconds < 3600) {
		amount = `${Math.round(seconds / 60)} minutes`;
	} else if (seconds < 5400) {
		amount = "an hour";
	} else if (seconds < 86_400) {
		amount = `${Math.round(seconds / 3600)} hours`;
	} else if (seconds < 129_600) {
		amount = "a day";
	} else {
		amount = `${Math.round(seconds / 86_400)} days`;
	}
	return diff < 0 ? `${amount} ago` : `in ${amount}`;
}
