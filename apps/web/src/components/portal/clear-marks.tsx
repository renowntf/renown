// The marks a mission carries for the signed-in merc, by rotation round
// (game-data rotation-clears.ts): the Cleared stamp for this round, the small
// "Cleared before" tag for a mission back in rotation that the merc cleared
// in an earlier round, and the clear XP still to earn this round. Drawn only;
// the card or sheet says the same in words to screen readers (clearWords).

import { Glyph } from "./shared";

import "../../styles/clear-marks.css";

/** The rubber stamp on a mission the player has cleared this round, like the
 * mark on a finished TF2 contract: a tick in a ring and the word. */
export function ClearedStamp({ className = "" }: { className?: string }) {
	return (
		<span aria-hidden="true" className={`pl-clear ${className}`}>
			<span className="pl-clear__ring">
				<Glyph name="check" />
			</span>
			Cleared
		</span>
	);
}

/**
 * The mark for a mission cleared in an earlier round and open again: an old
 * stamp in sepia ink, with a hollow ring and a dashed edge. It is never green
 * and never filled, so it cannot be read as this round's Cleared stamp. On a
 * card the two words stack, to fit the small photo of a phone card.
 */
export function ClearedBefore({ className = "" }: { className?: string }) {
	return (
		<span aria-hidden="true" className={`cm-before ${className}`}>
			<span className="cm-before__ring">
				<Glyph name="check" />
			</span>
			<span className="cm-before__words">
				<span>Cleared</span> <span>before</span>
			</span>
		</span>
	);
}

/** The clear XP this round still pays, as a gold tag. */
export function ClearXp({ xp }: { xp: number }) {
	if (xp <= 0) {
		return null;
	}
	return (
		<span
			aria-hidden="true"
			className="rn-tag rn-tag--gold cm-xp"
			title="Clear XP, paid once each time the mission is in rotation"
		>
			+{xp.toLocaleString("en-US")} XP
		</span>
	);
}

/** What the marks say, for screen readers. */
export function clearWords(
	cleared: boolean,
	before: boolean,
	xp: number
): string {
	if (cleared) {
		return ", cleared this round";
	}
	const pay = xp > 0 ? `, clear pays ${xp} XP` : "";
	return before
		? `, cleared in an earlier round, open again${pay}`
		: `, not cleared yet${pay}`;
}
