"use client";

// The ConTracker's picked card in the container the Credenza gave it
// (contracker-pda.tsx). On a phone that is the drawer, with its own Close
// key, swipe and Escape. On a wide device the card is drawn on the glass, so
// this shows it only while it is open, with a round key on its corner to put
// it away, and Escape does the same. Styles: styles/rotation/contracker-pda.css
// and contracker-drawer.css.

import {
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaMode,
} from "@renown/ui/components/credenza";
import { type ReactNode, useCallback, useEffect } from "react";

/** The card in whatever the Credenza gave it. The drawer brings its own
 * Close key, swipe and Escape. The glass draws the card itself, so here it
 * shows only while `open`, with a small key on its corner, and Escape puts it
 * away as the drawer's does. */
export function CardHolder({
	children,
	onOpenChange,
	open,
	title,
}: {
	children: ReactNode;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	title: string;
}) {
	const glass = useCredenzaMode() === "inline";
	const shut = useCallback(() => onOpenChange(false), [onOpenChange]);
	useEffect(() => {
		if (!(glass && open)) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				shut();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [glass, open, shut]);
	if (glass) {
		return open ? (
			<>
				{children}
				<button
					aria-label={`Close ${title}`}
					className="ct-dev__shut"
					onClick={shut}
					type="button"
				>
					<span aria-hidden="true">×</span>
				</button>
			</>
		) : null;
	}
	return (
		<CredenzaContent
			className="ct-pull"
			footer={<CredenzaClose className="ct-pull__close">Close</CredenzaClose>}
		>
			<CredenzaTitle className="sr-only">{title}</CredenzaTitle>
			{children}
		</CredenzaContent>
	);
}
