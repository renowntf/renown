"use client";

// A sheet over the Mann Co. Store: the item preview and the cart. On a wide
// screen it is the store's own sheet in the middle of a dimmed, hatched page;
// on a phone it is the site's bottom drawer (Credenza), with the sheet's
// buttons pinned under the content while it scrolls. Escape, a press beside
// it, a swipe down (phone) and its own Close buttons close it, and every way
// out plays the one closing sound.

import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useArrivingCredenza,
	useCredenzaMode,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import { type ComponentProps, type ReactNode, useEffect, useRef } from "react";

import { useHoldTab } from "../hold-tab";
import { playSound } from "../sound";

import "../../styles/mann-co.css";

export function StoreDialog({
	acts,
	children,
	label,
	onClose,
	onLeaving,
	wide = false,
}: {
	/** The sheet's buttons. On a phone they stay put in the drawer's footer;
	 * on a wide screen the sheet places them itself with StoreActs. */
	acts: ReactNode;
	children: ReactNode;
	label: string;
	/** Called once the sheet has closed (after its closing motion). */
	onClose: () => void;
	/** Called as the sheet starts to close, whichever way. */
	onLeaving?: () => void;
	wide?: boolean;
}) {
	const phone = useCredenzaPhone();
	const sheet = useArrivingCredenza(onClose);
	const back = useRef<HTMLDivElement>(null);
	const onOpenChange = (open: boolean) => {
		if (!open) {
			playSound("panel-close");
			onLeaving?.();
		}
		sheet.onOpenChange(open);
	};
	// The wide sheet takes the focus while it is open, keeps Tab in it and
	// hands the focus back to what had it. The phone's drawer does all three
	// by itself.
	useHoldTab(back, sheet.open && !phone);
	useEffect(() => {
		if (phone || !sheet.open) {
			return;
		}
		const before = document.activeElement;
		const page = back.current;
		page?.querySelector<HTMLElement>(".mc-sheet")?.focus();
		// A press on the hatched page closes the sheet at once, so the click
		// that follows (late after a tap) would land on the store under it.
		// That one click is swallowed.
		const onPress = (event: PointerEvent) => {
			if (event.target !== page) {
				return;
			}
			const swallow = (click: MouseEvent) => {
				click.preventDefault();
				click.stopPropagation();
			};
			document.addEventListener("click", swallow, {
				capture: true,
				once: true,
			});
			window.setTimeout(() => {
				document.removeEventListener("click", swallow, { capture: true });
			}, 800);
		};
		page?.addEventListener("pointerdown", onPress);
		return () => {
			page?.removeEventListener("pointerdown", onPress);
			if (before instanceof HTMLElement && before.isConnected) {
				before.focus();
			}
		};
	}, [phone, sheet.open]);
	const content = (
		<CredenzaContent
			className={wide ? "mc-sheet mc-sheet--wide" : "mc-sheet"}
			footer={phone ? <div className="mc-sheet__foot">{acts}</div> : undefined}
			panelProps={{
				"aria-label": label,
				"aria-modal": true,
				role: "dialog",
				tabIndex: -1,
			}}
		>
			{phone ? (
				<CredenzaTitle className="sr-only">{label}</CredenzaTitle>
			) : null}
			{phone ? children : <div className="mc-sheet__scroll">{children}</div>}
		</CredenzaContent>
	);
	return (
		<Credenza
			desktop="panel"
			onClosed={sheet.onClosed}
			onOpenChange={onOpenChange}
			open={sheet.open}
		>
			{phone ? (
				content
			) : (
				// The hatched page behind the wide sheet. A press on it lands
				// outside the sheet, so the Credenza closes it (and the effect
				// above keeps that press from reaching the store).
				<div className="mc-back" hidden={!sheet.open} ref={back}>
					{content}
				</div>
			)}
		</Credenza>
	);
}

/** Where a wide screen shows the sheet's buttons. On a phone they are in the
 * drawer's footer instead (StoreDialog's `acts`), so nothing is drawn here. */
export function StoreActs({ children }: { children: ReactNode }) {
	return useCredenzaMode() === "drawer" ? null : children;
}

/** A button that closes the sheet. StoreDialog plays the closing sound once
 * for every way out, so the button itself stays quiet. */
export function StoreClose(props: ComponentProps<typeof CredenzaClose>) {
	return <CredenzaClose {...props} data-sound="none" />;
}
