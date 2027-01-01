"use client";

// Small parts the party screens share: a merc's Steam picture, and the sheet
// the friends list and the mission picker open in.

import {
	Credenza,
	CredenzaContent,
	CredenzaTitle,
	useArrivingCredenza,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import Image from "next/image";
import {
	type CSSProperties,
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";

import { playSound } from "../sound";

/** A Steam picture, or the first letter of the name when there is none. */
export function Face({
	image,
	name,
	size,
}: {
	image: string | null;
	name: string;
	size: number;
}) {
	return (
		<span
			className="pt-face"
			style={{ "--pt-face": `${size}px` } as CSSProperties}
		>
			{image ? (
				// The Steam picture is on Steam's servers.
				<Image alt="" height={size} src={image} unoptimized width={size} />
			) : (
				<span aria-hidden="true">{(name.trim()[0] ?? "?").toUpperCase()}</span>
			)}
		</span>
	);
}

/** The sheet's own way to close, for its Close button: on a phone the
 * drawer slides away first. */
const SheetClose = createContext<(() => void) | null>(null);
/** True while the sheet around it must stay open. */
const SheetBusy = createContext(false);

/**
 * The sheet the friends list, the mission picker, the settings and the menu
 * open in. On a phone it is the site's bottom drawer; on a wider screen a
 * modal sheet on the browser's own dialog, so focus stays inside it, Escape
 * closes it and so does a click on the dimmed page around it. The owner
 * renders it only while it is open. While `busy` nothing the visitor does
 * closes it, so the answer to what they sent is never lost.
 */
export function PartySheet({
	busy = false,
	children,
	className,
	label,
	onClose,
}: {
	/** What the visitor sent from the sheet is on its way. */
	busy?: boolean;
	children: ReactNode;
	className?: string;
	label: string;
	onClose: () => void;
}) {
	const phone = useCredenzaPhone();
	const sheet = useArrivingCredenza(onClose);
	useEffect(() => {
		playSound("panel-open");
		return () => playSound("panel-close");
	}, []);
	if (!phone) {
		return (
			<WideSheet
				busy={busy}
				className={className}
				label={label}
				onClose={onClose}
			>
				<SheetBusy.Provider value={busy}>{children}</SheetBusy.Provider>
			</WideSheet>
		);
	}
	return (
		<Credenza
			held={busy}
			onClosed={sheet.onClosed}
			onOpenChange={sheet.onOpenChange}
			open={sheet.open}
		>
			<CredenzaContent className={`pt-sheet ${className ?? ""}`}>
				<CredenzaTitle className="sr-only">{label}</CredenzaTitle>
				<SheetClose.Provider value={sheet.close}>
					<SheetBusy.Provider value={busy}>
						<div className="rn-paper pt-sheet__body">{children}</div>
					</SheetBusy.Provider>
				</SheetClose.Provider>
			</CredenzaContent>
		</Credenza>
	);
}

function WideSheet({
	busy,
	children,
	className,
	label,
	onClose,
}: {
	busy: boolean;
	children: ReactNode;
	className?: string;
	label: string;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const close = useRef(onClose);
	close.current = onClose;
	// A layout effect: it closes the dialog while it is still on the page, so
	// the browser gives the focus back to the button that opened it.
	useLayoutEffect(() => {
		const dialog = ref.current;
		if (!dialog) {
			return;
		}
		if (!dialog.open) {
			dialog.showModal();
		}
		return () => dialog.close();
	}, []);
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog by itself; the click is for the dimmed page around it
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: a dialog's own close and cancel events
		<dialog
			aria-label={label}
			className={`pt-sheet ${className ?? ""}`}
			onCancel={(event) => {
				if (busy && event.target === ref.current) {
					event.preventDefault();
				}
			}}
			onClick={(event) => {
				if (!busy && event.target === ref.current) {
					close.current();
				}
			}}
			// A stray close event from an earlier mount (React mounts twice in
			// development) arrives after the sheet is open again: ignore it.
			onClose={() => {
				if (ref.current?.open) {
					return;
				}
				if (busy && ref.current) {
					// A second Escape closes it whatever onCancel says.
					ref.current.showModal();
					return;
				}
				close.current();
			}}
			ref={ref}
		>
			<div className="rn-paper pt-sheet__body">{children}</div>
		</dialog>
	);
}

/** The heading row of a sheet, with its Close button and any buttons of its
 * own before it. */
export function SheetHead({
	actions,
	children,
	label,
	onClose,
}: {
	actions?: ReactNode;
	children: ReactNode;
	label: string;
	onClose: () => void;
}) {
	const slide = useContext(SheetClose);
	const busy = useContext(SheetBusy);
	const close = (
		<button
			className="rn-btn rn-btn--sm"
			disabled={busy}
			onClick={slide ?? onClose}
			type="button"
		>
			Close
		</button>
	);
	return (
		<header className="pt-sheet__head">
			<div>
				<p className="pt-sheet__label">{label}</p>
				<h2>{children}</h2>
			</div>
			{actions ? (
				<div className="pt-sheet__actions">
					{actions}
					{close}
				</div>
			) : (
				close
			)}
		</header>
	);
}
