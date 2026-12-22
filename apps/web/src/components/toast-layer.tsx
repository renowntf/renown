"use client";

import { Toaster } from "@renown/ui/components/sonner";
import { useEffect, useRef } from "react";

import { modalOpened } from "./toast-layer-rules";

import "../styles/toast-layer.css";

// The site's toasts, kept above every open modal dialog. A modal dialog
// (party sheets, the mission picker) sits in the browser's top layer, over
// everything else on the page, so a toast said while one is open, such as a
// refused pick in the mission picker, would be hidden under it. The layer is
// a manual popover: shown again each time a modal dialog opens, it goes to
// the top of the top layer, above that dialog.

export function ToastLayer() {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const layer = ref.current;
		if (!layer || typeof layer.showPopover !== "function") {
			return;
		}
		const raise = () => {
			if (layer.matches(":popover-open")) {
				layer.hidePopover();
			}
			layer.showPopover();
		};
		raise();
		const watch = new MutationObserver((changes) => {
			if (modalOpened(changes.map((change) => change.target))) {
				raise();
			}
		});
		watch.observe(document.body, { attributeFilter: ["open"], subtree: true });
		return () => {
			watch.disconnect();
			if (layer.matches(":popover-open")) {
				layer.hidePopover();
			}
		};
	}, []);
	return (
		<div className="toast-layer" popover="manual" ref={ref}>
			{/* On a phone, toasts sit above the bottom tab bar. */}
			{/* No richColors: its green and red fills would cover the notice
			    plate every toast shares with the match-ready card
			    (styles/base/notices.css). */}
			{/* One at a time, like the notice cards they share the corner with. */}
			<Toaster mobileOffset={{ bottom: 88 }} visibleToasts={1} />
		</div>
	);
}
