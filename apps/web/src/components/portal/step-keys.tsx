"use client";

// Previous and Next under the thing a phone's drawer shows, for a list it
// came from. A swipe sideways on the drawer presses them
// (lib/touch-watch.ts). Styles: styles/base/touch.css.

/** The place of the open thing in its list, and the way to another one. */
export interface Steps {
	/** Counted from 0. */
	at: number;
	count: number;
	go: (to: number) => void;
}

/** The steps through `list` from `open`; none where it is not on it or is
 * all of it. */
export function stepsOf<T>(
	list: readonly T[],
	open: (one: T) => boolean,
	go: (one: T) => void
): Steps | null {
	const at = list.findIndex(open);
	return at < 0 || list.length < 2
		? null
		: {
				at,
				count: list.length,
				go: (to) => {
					const one = list[to];
					if (one !== undefined) {
						go(one);
					}
				},
			};
}

const KEYS = [
	{ path: "M10 3 5 8l5 5", step: -1, word: "Previous" },
	{ path: "m6 3 5 5-5 5", step: 1, word: "Next" },
] as const;

export function StepKeys({ steps }: { steps: Steps }) {
	const { at, count, go } = steps;
	const [back, next] = KEYS.map(({ path, step, word }) => (
		<button
			className="rn-steps__key"
			data-sound="tab"
			data-step={step}
			disabled={at + step < 0 || at + step >= count}
			key={word}
			onClick={(event) => {
				// The next one starts at its top, not where the last was read to.
				event.currentTarget
					.closest('[data-mode="drawer"]')
					?.querySelector('[data-slot$="-body"]')
					?.scrollTo({ top: 0 });
				go(at + step);
			}}
			type="button"
		>
			<svg aria-hidden="true" viewBox="0 0 16 16">
				<path d={path} />
			</svg>
			<span>{word}</span>
		</button>
	));
	return (
		<nav aria-label="Previous and next" className="rn-steps">
			{back}
			<small>
				{at + 1} of {count}
			</small>
			{next}
		</nav>
	);
}
