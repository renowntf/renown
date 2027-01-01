"use client";

// The order sheet on a phone (styles/lobby-dock.css): closed, a bar under
// the squad with the mission's ticket and the one green button; open, the
// whole sheet in the site's bottom drawer (@renown/ui Credenza), its action
// held at the drawer's foot. The bar keeps its row either way, so the squad
// never moves. Wider screens show the sheet as it is and never see the bar.
// While the party is in the queue, the ticket's top line is the queue clock
// in place of the playlist name (order-dock-rules.ts). The behaviour is
// use-order-dock.ts. A surge event on now, or within the hour, flags the
// closed bar (surge-ticket.tsx).

import type { AotSide, PartyQueue } from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { WithClock } from "../countdown";
import { AotTags } from "../portal/aot-tags";
import { siteTime } from "../site-clock";
import {
	clockCells,
	type DockTicketTop,
	dockTicketTop,
} from "./order-dock-rules";
import { DOCK_SHEET_ID, type OrderDock as Dock } from "./use-order-dock";

export function OrderDock({
	aotSide = null,
	children,
	dock,
	flag = null,
	list,
	mission,
	queue,
}: {
	/** The mission's Attack on Teufort side; null for any other mission. */
	aotSide?: AotSide | null;
	/** The order sheet (portal/order-sheet.tsx, compact). */
	children: ReactNode;
	dock: Dock;
	/** The surge event's flag on the closed bar (surge-ticket.tsx). */
	flag?: ReactNode;
	/** The playlist over the mission, "Missions"; null when the ticket
	 *  names the playlist itself. */
	list: string | null;
	/** The mission's map, or the playlist when none is chosen. */
	mission: string;
	/** The party's queue, null when it is in none. */
	queue: PartyQueue | null;
}) {
	const { open, sheet, slots } = dock;
	return (
		<aside aria-label="Orders" className="lb__side lb__side--deploy">
			<button
				aria-controls={sheet ? undefined : DOCK_SHEET_ID}
				aria-expanded={open}
				aria-haspopup="dialog"
				className="lb-dock"
				data-testid="lobby-dock"
				onClick={() => dock.setOpen(true)}
				type="button"
			>
				{flag}
				{queue ? (
					<WithClock>
						{(now) => (
							<TicketTop top={dockTicketTop(queue, list, siteTime(now))} />
						)}
					</WithClock>
				) : (
					<TicketTop top={dockTicketTop(null, list, 0)} />
				)}
				{aotSide ? (
					<span className="lb-dock__line">
						<b className="lb-dock__mission">{mission}</b>
						<AotTags side={aotSide} size="sm" />
					</span>
				) : (
					<b className="lb-dock__mission">{mission}</b>
				)}
				<span className="lb-dock__more">
					<span>Mission details</span>
					<Chevron />
				</span>
			</button>
			{sheet ? (
				<>
					{/* The sheet's box stands here while the drawer is shut. */}
					<div className="lb-hold" ref={slots.bar} />
					{createPortal(children, sheet)}
					<Credenza onOpenChange={dock.setOpen} open={open}>
						<CredenzaContent
							className="lb-sheet-drawer"
							footer={<div className="lb-hold" ref={slots.footer} />}
							header={
								<div className="lb-sheet-drawer__head">
									<CredenzaTitle className="sr-only">
										Mission orders
									</CredenzaTitle>
									<CredenzaClose className="lb-sheet-drawer__close">
										<span className="sr-only">Close mission details</span>
										<Chevron />
									</CredenzaClose>
								</div>
							}
						>
							<div className="lb-hold" ref={slots.body} />
						</CredenzaContent>
					</Credenza>
				</>
			) : (
				children
			)}
		</aside>
	);
}

/** The arrow on the bar's key: up to open, turned down to close. */
function Chevron() {
	return (
		<svg aria-hidden="true" height="12" viewBox="0 0 16 12" width="16">
			<path
				d="M2 9.5 8 3l6 6.5"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="3"
			/>
		</svg>
	);
}

/** The line over the mission: the playlist name, or the queue. The queue's
 *  words and clock are drawn for the eye, and on a narrow bar the words
 *  give way before the clock does; a screen reader gets the stage alone (no
 *  live region here: queue-action.tsx announces the stages). */
function TicketTop({ top }: { top: DockTicketTop }) {
	if (top === null) {
		return null;
	}
	if (top.kind === "list") {
		return <span className="lb-dock__list">{top.text}</span>;
	}
	const { clock, spoken, words } = top.line;
	return (
		<span className="lb-dock__list is-queue" data-testid="dock-queue">
			<span aria-hidden="true" className="lb-dock__queue">
				<span className="lb-dock__words">{words}</span>
				{clock ? (
					<span className="lb-dock__clock">
						{clockCells(clock).map((cell) => (
							<span
								className={cell.digit ? "lb-dock__digit" : undefined}
								key={cell.place}
							>
								{cell.char}
							</span>
						))}
					</span>
				) : null}
			</span>
			<span className="sr-only">{`${spoken},`}</span>
		</span>
	);
}
