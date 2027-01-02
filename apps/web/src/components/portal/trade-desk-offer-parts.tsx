"use client";

// The two halves of the offer desk that only a trade offer has: the shelf
// that switches between your backpack and theirs, and the note and send
// button under the trays.

import type { PortalSnapshot, TradeStack } from "@renown/game-data";
import { TRADE_MESSAGE_MAX } from "@renown/game-data";

import { useTabSlide } from "../tab-slide";
import type { PartnerBackpack } from "./trade-desk-hooks";
import { Shelf, ShelfHint, type SlotTips } from "./trade-desk-parts";
import { swapLine } from "./trade-desk-rules";

export type OfferShelfSide = "theirs" | "yours";

const SIDES: readonly OfferShelfSide[] = ["yours", "theirs"];

/** Your backpack or the other merc's, one at a time. */
export function OfferShelf({
	get,
	give,
	inventory,
	onBars,
	onPickTheirs,
	onPickYours,
	onShelf,
	partnerName,
	shelf,
	snapshot,
	theirs,
	tips,
}: {
	get: readonly TradeStack[];
	give: readonly TradeStack[];
	inventory: readonly TradeStack[];
	/** So many bars on the side of the backpack on screen. */
	onBars: (bars: number) => void;
	onPickTheirs: (itemId: string, many: boolean) => void;
	onPickYours: (itemId: string, many: boolean) => void;
	onShelf: (shelf: OfferShelfSide) => void;
	partnerName: string;
	shelf: OfferShelfSide;
	snapshot: PortalSnapshot;
	theirs: PartnerBackpack | null;
	tips: SlotTips;
}) {
	const slide = useTabSlide({ ids: SIDES, onPick: onShelf, value: shelf });
	return (
		<div className="rn-panel td-shelf">
			<div
				aria-label="Whose backpack"
				className="rn-picks"
				ref={slide.row}
				role="tablist"
			>
				<button
					aria-selected={slide.open === "yours"}
					className={slide.open === "yours" ? "is-on" : ""}
					onClick={() => onShelf("yours")}
					role="tab"
					type="button"
				>
					Your backpack
				</button>
				<button
					aria-selected={slide.open === "theirs"}
					className={slide.open === "theirs" ? "is-on" : ""}
					onClick={() => onShelf("theirs")}
					role="tab"
					type="button"
				>
					{partnerName}'s backpack
				</button>
			</div>
			{slide.shown.map((side) => (
				<div className="rn-slide-page" key={side} {...slide.pane(side)}>
					{side === "yours" ? (
						<Shelf
							held={inventory}
							label="Offer"
							onBars={onBars}
							onPick={onPickYours}
							placed={give}
							snapshot={snapshot}
							tips={tips}
						/>
					) : (
						<>
							{theirs?.note ? (
								<p className="td-line" role="status">
									{theirs.note}
								</p>
							) : null}
							<Shelf
								held={theirs ? theirs.items : null}
								label="Ask for"
								onBars={onBars}
								onPick={onPickTheirs}
								placed={get}
								snapshot={snapshot}
								theirs
								tips={tips}
							/>
						</>
					)}
				</div>
			))}
			<ShelfHint />
		</div>
	);
}

/** The note to the other merc, a word of warning, and Send offer. */
export function OfferSend({
	get,
	give,
	message,
	onMessage,
	onSend,
	partnerName,
	sending,
}: {
	get: readonly TradeStack[];
	give: readonly TradeStack[];
	message: string;
	onMessage: (message: string) => void;
	onSend: () => void;
	partnerName: string;
	sending: boolean;
}) {
	const empty = give.length + get.length === 0;
	let warning: string | null = null;
	if (give.length > 0 && get.length === 0) {
		warning = `You get nothing back. This is a gift to ${partnerName}.`;
	} else if (give.length === 0 && get.length > 0) {
		warning = `You offer nothing for it. ${partnerName} may well say no.`;
	}
	return (
		<div className="td-act">
			<label className="td-note">
				<span>A note for {partnerName}</span>
				<input
					autoComplete="off"
					className="rn-input"
					maxLength={TRADE_MESSAGE_MAX}
					name="trade-note"
					onChange={(event) => onMessage(event.target.value)}
					placeholder="Optional"
					type="text"
					value={message}
				/>
			</label>
			{warning ? (
				<p className="td-warn" role="status">
					{warning}
				</p>
			) : null}
			<button
				className="rn-btn rn-btn--go td-act__main"
				data-sound="none"
				data-testid="trade-send"
				disabled={empty || sending}
				onClick={onSend}
				type="button"
			>
				{sending ? "Sending" : "Send offer"}
				<small>
					{empty ? "Put something on either side first" : swapLine(give, get)}
				</small>
			</button>
		</div>
	);
}
