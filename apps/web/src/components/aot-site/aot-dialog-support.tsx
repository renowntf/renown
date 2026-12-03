"use client";

import { useEffect } from "react";

// The photo dialogs on the Attack on Teufort page open and close with
// invoker commands (commandfor/command) and close on a click outside with
// closedby="any". Where a browser has neither yet, this fills them in for
// the page's own dialogs only, and does nothing where the browser has them.

const DIALOGS = "dialog.aot-pop";

/** True when a point lies outside the dialog's box. */
function outside(dialog: HTMLDialogElement, x: number, y: number): boolean {
	const box = dialog.getBoundingClientRect();
	return x < box.left || x > box.right || y < box.top || y > box.bottom;
}

export function AotDialogSupport() {
	useEffect(() => {
		const undo: (() => void)[] = [];

		if (!("commandForElement" in HTMLButtonElement.prototype)) {
			const onClick = (event: MouseEvent) => {
				const button = (event.target as Element | null)?.closest?.(
					"button[commandfor]"
				);
				const target = button
					? document.getElementById(button.getAttribute("commandfor") ?? "")
					: null;
				if (!(target instanceof HTMLDialogElement && target.matches(DIALOGS))) {
					return;
				}
				const command = button?.getAttribute("command");
				if (command === "show-modal" && !target.open) {
					target.showModal();
				} else if (command === "close" && target.open) {
					target.close();
				}
			};
			document.addEventListener("click", onClick);
			undo.push(() => document.removeEventListener("click", onClick));
		}

		if (!("closedBy" in HTMLDialogElement.prototype)) {
			// Light dismiss: both the press and the release must land outside.
			for (const dialog of document.querySelectorAll<HTMLDialogElement>(
				DIALOGS
			)) {
				let pressedOutside = false;
				const onDown = (event: PointerEvent) => {
					pressedOutside = outside(dialog, event.clientX, event.clientY);
				};
				const onUp = (event: PointerEvent) => {
					if (pressedOutside && outside(dialog, event.clientX, event.clientY)) {
						dialog.close();
					}
					pressedOutside = false;
				};
				dialog.addEventListener("pointerdown", onDown);
				dialog.addEventListener("pointerup", onUp);
				undo.push(() => {
					dialog.removeEventListener("pointerdown", onDown);
					dialog.removeEventListener("pointerup", onUp);
				});
			}
		}

		return () => {
			for (const step of undo) {
				step();
			}
		};
	}, []);

	return null;
}
