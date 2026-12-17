// The "Load 3D" button of a MercStage whose model file did not download
// after its tries (merc-stage-run.ts): the painted art stays, and the button
// builds the stage again. While that runs it keeps its place and focus,
// says it is loading and does nothing when pressed; it goes once the model
// is in, and offers itself again if the model still does not come. A plain
// button: tap, click, Enter or Space; its name says whose model it loads.
// Styled with the site's small button (styles/base/buttons.css) and placed
// over the stage by styles/shapes/stage-retry.css.

/** Where the button is: not shown, offered, or loading after a press. */
export type StageRetry = "none" | "offer" | "trying";

/** The button's next state when the stage's state changes. */
export function retryAfterState(
	retry: StageRetry,
	state: "loading" | "ready" | "failed"
): StageRetry {
	// Loading after a press: the button stays, loading. Loading anything
	// else (the stage's merc or robot changed), loaded, or failed for a
	// reason a new download does not mend (the browser took the WebGL
	// context back): no button. A stage that failed on a download says so
	// right after (onRetryable), and the button is back.
	return state === "loading" && retry === "trying" ? "trying" : "none";
}

export function StageRetryButton({
	label,
	onRetry,
	retry,
}: {
	/** Whose model: the merc, robot or boss name. */
	label: string;
	onRetry: () => void;
	retry: StageRetry;
}) {
	if (retry === "none") {
		return null;
	}
	const trying = retry === "trying";
	return (
		<button
			aria-busy={trying || undefined}
			aria-disabled={trying || undefined}
			aria-label={
				trying ? `Loading 3D model of ${label}` : `Load 3D model of ${label}`
			}
			className="rn-btn rn-btn--sm stage-retry"
			data-testid="stage-load-3d"
			onClick={trying ? undefined : onRetry}
			type="button"
		>
			{trying ? "Loading 3D" : "Load 3D"}
		</button>
	);
}
