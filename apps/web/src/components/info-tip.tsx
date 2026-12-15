"use client";

// An item's info box that a finger can open too. With a pointer it is the
// small TF2 box over the slot (portal/slot-tip.ts places it); after a tap on
// a phone it is the site's bottom drawer (the shared Credenza), with the
// item's name as its heading and the same lines under it. One helper for
// every slot grid with an info box: the backpack, the Collector's Book, the
// trade counter and its offers.

import {
	Credenza,
	CredenzaContent,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";

import { type SlotTips, tipStyle } from "./portal/slot-tip";

export function InfoTip({
	children,
	className,
	id,
	style,
	tips,
	title,
}: {
	/** The lines under the name. */
	children?: ReactNode;
	/** The box's look: `bp-tip--heads`, `cb-tip is-missing`. */
	className?: string;
	/** For the slot's aria-describedby while the box is over it. */
	id?: string;
	/** Custom properties for the colours (--quality, --tone). */
	style?: CSSProperties;
	tips: SlotTips;
	/** The item's name: the box's first line, the drawer's heading. */
	title: string;
}) {
	const { sheet, tip } = tips;
	if (!tip) {
		return null;
	}
	if (tip.sheet) {
		const look = `rn-infotip ${className ?? ""}`;
		return (
			<Credenza
				onClosed={sheet.onClosed}
				onOpenChange={sheet.onOpenChange}
				open={sheet.open}
			>
				<CredenzaContent
					className="rn-infotip-sheet"
					header={
						<div className={look} style={style}>
							<CredenzaTitle className="rn-infotip__title">
								{title}
							</CredenzaTitle>
						</div>
					}
				>
					<div className={look} style={style}>
						{children}
					</div>
				</CredenzaContent>
			</Credenza>
		);
	}
	return createPortal(
		<div
			className={`bp-tip ${className ?? ""}`}
			id={id}
			key={tip.id}
			role="tooltip"
			style={{ ...tipStyle(tip), ...style }}
		>
			<b>{title}</b>
			{children}
		</div>,
		document.body
	);
}

/** The small round "i" on a slot whose tap does something else (it moves
 * the item): on a touch screen it opens the slot's box. A mouse points at
 * the slot instead, so there the button is not drawn (views/backpack.css). */
export function InfoTipButton({
	itemId,
	label,
	tips,
}: {
	itemId: string;
	/** The item's name, for the button's own name. */
	label: string;
	tips: SlotTips;
}) {
	const open = tips.tip?.id === itemId;
	return (
		<button
			aria-expanded={open}
			aria-label={`About ${label}`}
			className="rn-infotip-btn"
			data-sound="click"
			onClick={(event) => {
				// The slot next to it is the box's anchor, as when pointed at.
				const slot = event.currentTarget.parentElement ?? event.currentTarget;
				if (open) {
					tips.hide();
				} else {
					tips.show(itemId, slot, "tap");
				}
			}}
			type="button"
		>
			<svg aria-hidden="true" viewBox="0 0 16 16">
				<path d="M8 3.2a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6zM6.6 7h2.5v5.2h1.2V13H5.7v-.8h1.2V7.8h-.3z" />
			</svg>
		</button>
	);
}
