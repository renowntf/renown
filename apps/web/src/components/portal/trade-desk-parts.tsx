"use client";

// The pieces of the trade counter both desks share: the backpack shelf, the
// two trays, the swap coin between them, the head of the desk and the info
// box of the cell the pointer is on.

import type { PortalSnapshot, TradeStack } from "@renown/game-data";
import { TRADE_BARS_ID } from "@renown/game-data";
import type { ReactNode } from "react";

import { SkelLines } from "../skeleton-bars";
import type { SlotTips } from "./slot-tip";
import { BarsField } from "./trade-bars";
import {
	heldOf,
	MANY,
	SHELF_CELLS,
	TRAY_CELLS,
	TRAY_STATES,
	type TrayState,
} from "./trade-desk-rules";
import { countLine, Face, TradeCell, TradeTip } from "./trade-parts";

export type { SlotTips } from "./slot-tip";

/** The backpack on its way: rows of the shelf (skeleton-bars.tsx). */
const SHELF_WAIT = ["100%", "100%", "62%"] as const;

function blanks(filled: number, least: number, prefix: string): ReactNode[] {
	return Array.from({ length: Math.max(0, least - filled) }, (_, index) => (
		<span
			aria-hidden="true"
			className="bp-cell tr-cell is-empty"
			// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
			key={`${prefix}-${index}`}
		/>
	));
}

/** The top of a desk: the way out, and who the trade is with. */
export function DeskHead({
	backLabel,
	children,
	eyebrow,
	onBack,
	title,
}: {
	backLabel: string;
	/** A note at the right end of the head. */
	children?: ReactNode;
	eyebrow: string;
	onBack: () => void;
	title: string;
}) {
	return (
		<header className="td-head">
			<button
				className="rn-btn rn-btn--sm"
				data-sound="panel-close"
				onClick={onBack}
				type="button"
			>
				{backLabel}
			</button>
			<div>
				<p className="rn-eyebrow">{eyebrow}</p>
				<h2>{title}</h2>
			</div>
			{children}
		</header>
	);
}

/** A backpack to pick from. A cell shows how many are still in it. */
export function Shelf({
	held,
	label,
	onBars,
	onPick,
	placed,
	snapshot,
	theirs = false,
	tips,
}: {
	held: readonly TradeStack[] | null;
	label: string;
	/** So many bars on the side; without it bars cannot be put down now. */
	onBars?: (bars: number) => void;
	onPick: (itemId: string, many: boolean) => void;
	placed: readonly TradeStack[];
	snapshot: PortalSnapshot;
	/** The other merc's backpack: how many bars they have is not told. */
	theirs?: boolean;
	tips: SlotTips;
}) {
	if (held === null) {
		return (
			<SkelLines
				className="td-shelf__wait"
				height={64}
				label="Opening the backpack"
				widths={SHELF_WAIT}
			/>
		);
	}
	if (held.length === 0) {
		return (
			<div className="rn-empty td-shelf__none">
				<strong>Nothing to trade here</strong>
			</div>
		);
	}
	const bars = heldOf(held, TRADE_BARS_ID);
	const items = held.filter((stack) => stack.itemId !== TRADE_BARS_ID);
	const field =
		onBars && bars > 0 ? (
			<BarsField
				bars={heldOf(placed, TRADE_BARS_ID)}
				held={theirs ? undefined : bars}
				max={bars}
				onBars={onBars}
			/>
		) : null;
	const cells = (
		<div className="td-shelf__grid">
			{items.map((stack) => {
				const left =
					stack.count -
					(placed.find((entry) => entry.itemId === stack.itemId)?.count ?? 0);
				return (
					<TradeCell
						count={left}
						dim={left <= 0}
						key={stack.itemId}
						label={label}
						onPick={onPick}
						snapshot={snapshot}
						stack={stack}
						tip={tips}
					/>
				);
			})}
			{blanks(items.length, SHELF_CELLS, "shelf")}
		</div>
	);
	return (
		<>
			{field}
			{cells}
		</>
	);
}

/** The line under a shelf on how to move items. */
export function ShelfHint() {
	return (
		<p className="td-shelf__hint">
			<span>Hold Shift to move {MANY}.</span>
		</p>
	);
}

/** One side of the trade. With `onPick` its cells can be taken back. */
export function Tray({
	changed = false,
	face,
	heading,
	onPick,
	snapshot,
	stacks,
	state,
	team,
	tips,
	who,
}: {
	/** The other merc just changed this side: it flashes. */
	changed?: boolean;
	face: { avatarUrl: string | null; displayName: string };
	heading: string;
	onPick?: (itemId: string, many: boolean) => void;
	snapshot: PortalSnapshot;
	stacks: readonly TradeStack[];
	state: TrayState;
	team: "blu" | "red";
	tips: SlotTips;
	who: string;
}) {
	return (
		<section
			aria-label={`${heading}: ${countLine(stacks)}`}
			className={`td-tray td-tray--${team} is-${state} ${changed ? "is-changed" : ""}`}
			data-testid={`trade-tray-${team}`}
		>
			<header>
				<Face player={face} team={team} />
				<p>
					<b>{heading}</b>
					<small>{who}</small>
				</p>
				{state === "plain" ? (
					<span className="td-tray__count">{countLine(stacks)}</span>
				) : (
					<span className="td-tray__state">{TRAY_STATES[state]}</span>
				)}
			</header>
			<div className="td-tray__cells">
				{stacks.map((stack) => (
					<TradeCell
						key={stack.itemId}
						label="Take back"
						onPick={onPick}
						snapshot={snapshot}
						stack={stack}
						tip={tips}
					/>
				))}
				{blanks(stacks.length, TRAY_CELLS, team)}
			</div>
		</section>
	);
}

export function SwapCoin() {
	return (
		<span className="rn-coin td-swap">
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M7.5 2 2 8.2h3.6V15h3.8V8.2H13zM16.5 22l5.5-6.2h-3.6V9h-3.8v6.8H11z" />
			</svg>
		</span>
	);
}

/** The info box of the cell the pointer is on, or whose "i" was tapped. */
export function DeskTip({
	snapshot,
	tips,
}: {
	snapshot: PortalSnapshot;
	tips: SlotTips;
}) {
	return <TradeTip snapshot={snapshot} tips={tips} />;
}
