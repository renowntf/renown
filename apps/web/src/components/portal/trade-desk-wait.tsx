"use client";

import { LOST_LINE } from "./trade-desk-rules";

/** A live trade that is not on screen yet. Back is always there: an API that
 * does not answer keeps nobody at the counter. */
export function CounterWait({
	lost,
	onBack,
	problem,
}: {
	/** The last few looks got no answer. */
	lost: boolean;
	onBack: () => void;
	problem: string | null;
}) {
	return (
		<section className="td" data-mode="live" data-testid="trade-desk">
			<div aria-live="polite" className="rn-empty" role="status">
				<strong>
					{problem ?? (lost ? LOST_LINE : "Walking up to the counter")}
				</strong>
				<button className="rn-btn rn-btn--sm" onClick={onBack} type="button">
					Back
				</button>
			</div>
		</section>
	);
}
