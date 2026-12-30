"use client";

// What stands in a panel's place while its answer is on the way, and when
// the answer did not come (styles/admin/rows.css). No admin page shows an
// empty panel without a word.

import { SkelLines } from "@/components/skeleton-bars";

export function LoadWait() {
	return (
		<section className="rn-panel admin-section">
			<SkelLines
				height={22}
				label="Loading"
				widths={["38%", "100%", "100%", "72%"]}
			/>
		</section>
	);
}

export function LoadFailed({
	onRetry,
	text = "Could not load this. Try again.",
}: Readonly<{ onRetry: () => void; text?: string }>) {
	return (
		<div className="rn-callout rn-staff__callout" role="alert">
			<strong>{text}</strong>
			<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
				Retry
			</button>
		</div>
	);
}

/** Over a panel whose last read again failed: what it shows is older. */
export function RefreshFailed({ onRetry }: Readonly<{ onRetry: () => void }>) {
	return (
		<LoadFailed
			onRetry={onRetry}
			text="Could not refresh this. What you see can be out of date."
		/>
	);
}

/** What the API refused, in its own words. */
export function Refused({ text }: Readonly<{ text: string }>) {
	return (
		<div className="rn-callout rn-staff__callout" role="alert">
			<strong>{text}</strong>
		</div>
	);
}
