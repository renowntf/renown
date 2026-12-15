"use client";

import { type ReactNode, useEffect, useId } from "react";

/**
 * A form over a list (staff-admin.css): a panel under its heading on a wide
 * screen, a drawer from the bottom on a phone, at most half the screen tall.
 * Escape or a tap outside closes it. Lives inside an `.admin-staff` section.
 */
export function AdminSheet({
	children,
	onClose,
	title,
}: {
	children: ReactNode;
	onClose: () => void;
	title: string;
}) {
	const titleId = useId();
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onClose();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return (
		<>
			<button
				aria-label="Close"
				className="admin-staff__scrim"
				onClick={onClose}
				tabIndex={-1}
				type="button"
			/>
			<div
				aria-labelledby={titleId}
				className="admin-chat__sheet admin-staff__sheet"
				role="dialog"
			>
				<h4 className="admin-staff__sheet-title" id={titleId}>
					{title}
				</h4>
				{children}
			</div>
		</>
	);
}
