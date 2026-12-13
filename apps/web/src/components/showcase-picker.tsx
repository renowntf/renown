"use client";

// The frame of the showcase's picker (showcase.tsx fills it): its heading
// and count, the shelf as it will look, the things to pick and the buttons.
// On a phone it is the site's bottom drawer, where the heading, the shelf
// and the buttons stay put while the list scrolls between them; on a wider
// screen the paper card over the dimmed page it has always been.

import {
	Credenza,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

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
			<section
				aria-label="Pick your showcase"
				aria-modal="true"
				className="sc-picker"
				role="dialog"
			>
				<header className="sc-picker__head">
					<div>
						<h3>{title}</h3>
					</div>
					<span className="sc-picker__count">{count}</span>
				</header>
				{shelf}
				<div className="sc-picker__list">{children}</div>
				<footer className="sc-picker__foot">{foot}</footer>
			</section>
		</div>,
		document.body
	);
}
