"use client";

// The sheet of the admin portal: the site's floating card (PartySheet) with
// a question or a form in it, at a card's width. On a phone it is the bottom
// drawer. A question has its words and two buttons, the one that acts first.

import type { ReactNode } from "react";

import { PartySheet } from "@/components/portal/party-parts";

import "../../styles/party.css";
import "../../styles/admin/sheet.css";

export function StaffSheet({
	children,
	onClose,
	title,
}: Readonly<{ children: ReactNode; onClose: () => void; title: string }>) {
	return (
		<PartySheet className="rn-staffsheet" label={title} onClose={onClose}>
			<h2 className="rn-staffsheet__title">{title}</h2>
			{/* The drawer stands outside the admin pages, so the fields' own
			    rules come along with it. */}
			<div className="rn-admin rn-staffsheet__body">{children}</div>
		</PartySheet>
	);
}

export function StaffQuestion({
	act,
	busy = false,
	cancel = "Cancel",
	children,
	look,
	onAct,
	onClose,
	title,
}: Readonly<{
	/** The word on the button that does it. */
	act: string;
	busy?: boolean;
	cancel?: string;
	children?: ReactNode;
	/** Blu grants, red takes something away. */
	look: "blu" | "red";
	onAct: () => void;
	onClose: () => void;
	title: string;
}>) {
	return (
		<StaffSheet onClose={onClose} title={title}>
			{children}
			<div className="rn-staffsheet__buttons">
				<button
					className={`rn-btn rn-btn--${look}`}
					disabled={busy}
					onClick={onAct}
					type="button"
				>
					{act}
				</button>
				<button className="rn-btn" onClick={onClose} type="button">
					{cancel}
				</button>
			</div>
		</StaffSheet>
	);
}
