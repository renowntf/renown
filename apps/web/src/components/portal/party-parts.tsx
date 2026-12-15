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

/**
 * The sheet the friends list, the mission picker, the settings and the menu
 * open in. On a phone it is the site's bottom drawer; on a wider screen a
 * modal sheet on the browser's own dialog, so focus stays inside it, Escape
 * closes it and so does a click on the dimmed page around it. The owner
 * renders it only while it is open.
 */
export function PartySheet({
	children,
	className,
	label,
	onClose,
}: {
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
			<WideSheet className={className} label={label} onClose={onClose}>
				{children}
			</WideSheet>
		);
	}
	return (
		<Credenza
			onClosed={sheet.onClosed}
			onOpenChange={sheet.onOpenChange}
			open={sheet.open}
		>
			<CredenzaContent className={`pt-sheet ${className ?? ""}`}>
				<CredenzaTitle className="sr-only">{label}</CredenzaTitle>
				<SheetClose.Provider value={sheet.close}>
					<div className="rn-paper pt-sheet__body">{children}</div>
				</SheetClose.Provider>
			</CredenzaContent>
		</Credenza>
	);
}

function WideSheet({
	children,
	className,
	label,
	onClose,
}: {
	children: ReactNode;
	className?: string;
	label: string;
	onClose: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const close = useRef(onClose);
	close.current = onClose;
	useEffect(() => {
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
		<dialog
			aria-label={label}
			className={`pt-sheet ${className ?? ""}`}
			onClick={(event) => {
				if (event.target === ref.current) {
					close.current();
				}
			}}
			// A stray close event from an earlier mount (React mounts twice in
			// development) arrives after the sheet is open again: ignore it.
			onClose={() => {
				if (!ref.current?.open) {
					close.current();
				}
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
	const close = (
		<button
			className="rn-btn rn-btn--sm"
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
