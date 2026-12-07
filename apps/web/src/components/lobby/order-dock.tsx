"use client";

// The order sheet on a phone (styles/lobby-dock.css): closed, a bar under
// the squad with the mission's ticket and the one green button; open, the
// whole sheet over the lineup, held like a dialog. The bar keeps its row
// either way, so the squad never moves. Wider screens show the sheet as it
// is and never see the bar. The behaviour is use-order-dock.ts.

import type { ReactNode } from "react";

import { DOCK_SHEET_ID, type OrderDock as Dock } from "./use-order-dock";

export function OrderDock({
	children,
	dock,
	list,
	mission,
}: {
	/** The order sheet (portal/order-sheet.tsx, compact). */
	children: ReactNode;
	dock: Dock;
	/** The playlist over the mission, "Missions"; null when the ticket
	 *  names the playlist itself. */
	list: string | null;
	/** The mission's map, or the playlist when none is chosen. */
	mission: string;
}) {
	const { open } = dock;
	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: open, the aside is a dialog over a dimmed lobby, and a tap on that dim beside the sheet closes it; the bar's button, Escape and a swipe down do the same
		// biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-modal is set only while open, when the aside has role dialog
		// biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it (use-order-dock.ts)
		<aside
			aria-label={open ? "Mission orders" : "Orders"}
			aria-modal={open ? true : undefined}
			className="lb__side lb__side--deploy"
			onClick={dock.onBackdropClick}
			onTouchEnd={dock.onTouchEnd}
			onTouchStart={dock.onTouchStart}
			ref={dock.asideRef}
			role={open ? "dialog" : undefined}
		>
			<button
				aria-controls={DOCK_SHEET_ID}
				aria-expanded={open}
				className="lb-dock"
				data-testid="lobby-dock"
				onClick={dock.toggle}
				ref={dock.barRef}
				type="button"
			>
				<span aria-hidden="true" className="lb-dock__grip" />
				{list ? <span className="lb-dock__list">{list}</span> : null}
				<b className="lb-dock__mission">{mission}</b>
				<span className="lb-dock__more">
					<span>{open ? "Close mission details" : "Mission details"}</span>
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
				</span>
			</button>
			{children}
		</aside>
	);
}
