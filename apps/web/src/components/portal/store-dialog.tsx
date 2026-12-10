"use client";

// A sheet over the Mann Co. Store: the item preview and the cart. Escape or
// a click beside it closes it, and it takes the focus while it is open.

import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";

export function StoreDialog({
	children,
	label,
	onClose,
	wide = false,
}: {
	children: ReactNode;
	label: string;
	onClose: () => void;
	wide?: boolean;
}) {
	const sheet = useRef<HTMLElement>(null);
	// Reads the newest onClose, so the sheet takes the focus once, not on
	// every render of the store behind it.
	const close = useEffectEvent(onClose);
	useEffect(() => {
		const before = document.activeElement;
		sheet.current?.focus();
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") {
				close();
			}
		}
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			if (before instanceof HTMLElement && before.isConnected) {
				before.focus();
			}
		};
	}, []);
	return (
		<div className="mc-back">
			<button
				aria-label="Close"
				className="mc-back__close"
				data-sound="panel-close"
				onClick={onClose}
				tabIndex={-1}
				type="button"
			/>
			<section
				aria-label={label}
				aria-modal="true"
				className="mc-sheet"
				data-wide={wide}
				ref={sheet}
				role="dialog"
				tabIndex={-1}
			>
				{children}
			</section>
		</div>
	);
}
