"use client";

// The Titan.TF strip: one more strip in the announcement area, after the
// admins' own. Closing it is kept in this browser only, per copy version.
// Under a screen's title, where one strip shows at a time, it is last in
// line: it shows only when no announcement is left (titan-promo.css).

import { useSyncExternalStore } from "react";

import {
	showTitanPromo,
	TITAN_PROMO_COPY,
	TITAN_PROMO_DISMISSED,
	TITAN_PROMO_ENABLED,
	titanPromoDismissKey,
	titanPromoUrl,
} from "./titan-promo-data";

import "../../styles/titan-promo.css";

function readStored(key: string): string | null {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

/** Closed where localStorage can't keep it (private mode): this visit only. */
let closedThisVisit = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function readOpen(): boolean {
	return (
		!closedThisVisit &&
		showTitanPromo(TITAN_PROMO_ENABLED, readStored(titanPromoDismissKey()))
	);
}

/** The server draws the strip whenever it is switched on; a browser that
 * closed it hides it before the first paint (titanPromoClosedScript). */
function readServerOpen(): boolean {
	return TITAN_PROMO_ENABLED;
}

/** Whether the strip shows, and how to close it. */
export function useTitanPromo(): { close: () => void; open: boolean } {
	const open = useSyncExternalStore(subscribe, readOpen, readServerOpen);
	const close = () => {
		try {
			window.localStorage.setItem(
				titanPromoDismissKey(),
				TITAN_PROMO_DISMISSED
			);
		} catch {
			// Private mode: it stays closed for this visit only.
			closedThisVisit = true;
		}
		for (const listener of listeners) {
			listener();
		}
	};
	return { close, open };
}

export function TitanPromoStrip({
	current = false,
	onDismiss,
}: {
	/** Its turn where one strip shows at a time: no announcement is left. */
	current?: boolean;
	onDismiss: () => void;
}) {
	const copy = TITAN_PROMO_COPY;
	return (
		<div
			className="nt-banner__strip nt-banner__strip--titan"
			data-current={current ? "true" : undefined}
			data-testid="titan-promo"
		>
			<span className="nt-banner__tag">{copy.tag}</span>
			<p className="nt-banner__text">
				<b>{copy.title}</b>
				<span>{copy.body}</span>
			</p>
			<a
				className="nt-btn nt-btn--titan"
				data-sound="click"
				href={titanPromoUrl()}
				rel="noopener"
				target="_blank"
			>
				{copy.cta}
			</a>
			<button
				aria-label={`Dismiss: ${copy.title}`}
				className="nt-banner__close"
				data-sound="panel-close"
				onClick={onDismiss}
				title="Dismiss"
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 16 16">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</div>
	);
}
