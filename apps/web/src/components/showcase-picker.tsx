"use client";

// The frame of the showcase's picker (showcase.tsx fills it): its heading
// and count, the shelf as it will look, the things to pick and the buttons.
// On a phone it is the site's bottom drawer, where the heading, the shelf
// and the buttons stay put while the list scrolls between them; on a wider
// screen the paper card over the dimmed page it has always been. The stats of
// the profile hero are picked in the same frame (profile-hero/stat-picker.tsx).

import {
	Credenza,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { useHoldTab } from "./hold-tab";

/** The paper card on a wide screen: it takes the focus while it is open,
 * keeps Tab in it, gives the focus back after, and Escape closes it. */
function PickerCard({
	children,
	onClose,
	title,
}: {
	children: ReactNode;
	onClose: () => void;
	title: string;
}) {
	const card = useRef<HTMLElement>(null);
	const close = useRef(onClose);
	close.current = onClose;
	useHoldTab(card);
	useEffect(() => {
		const before = document.activeElement;
		card.current?.focus();
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && !event.defaultPrevented) {
				// Taken: the page's own Escape (back, the menu) must not run too.
				event.preventDefault();
				close.current();
			}
		};
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("keydown", onKey);
			if (before instanceof HTMLElement) {
				before.focus();
			}
		};
	}, []);
	return (
		<section
			aria-label={title}
			aria-modal="true"
			className="sc-picker"
			ref={card}
			role="dialog"
			tabIndex={-1}
		>
			{children}
		</section>
	);
}

export function ShowcasePicker({
	children,
	count,
	foot,
	onOpenChange,
	open,
	shelf,
	title,
}: {
	/** The things to pick, by group. */
	children: ReactNode;
	count: string;
	/** The buttons: clear, cancel, save. */
	foot: ReactNode;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	/** The shelf as it will look with the picks. */
	shelf: ReactNode;
	title: string;
}) {
	const phone = useCredenzaPhone();
	if (phone) {
		return (
			<Credenza onOpenChange={onOpenChange} open={open}>
				<CredenzaContent
					className="sc-picker"
					footer={<footer className="sc-picker__foot">{foot}</footer>}
					header={
						<div className="sc-picker__top">
							<header className="sc-picker__head">
								<CredenzaTitle className="sc-picker__title">
									{title}
								</CredenzaTitle>
								<span className="sc-picker__count">{count}</span>
							</header>
							{shelf}
						</div>
					}
				>
					<div className="sc-picker__list">{children}</div>
				</CredenzaContent>
			</Credenza>
		);
	}
	if (!open) {
		return null;
	}
	return createPortal(
		<div className="rn-app sc-veil">
			<button
				aria-label="Close"
				className="sc-veil__shade"
				onClick={() => onOpenChange(false)}
				tabIndex={-1}
				type="button"
			/>
			<PickerCard onClose={() => onOpenChange(false)} title={title}>
				<header className="sc-picker__head">
					<div>
						<h3>{title}</h3>
					</div>
					<span className="sc-picker__count">{count}</span>
				</header>
				{shelf}
				<div className="sc-picker__list">{children}</div>
				<footer className="sc-picker__foot">{foot}</footer>
			</PickerCard>
		</div>,
		document.body
	);
}
