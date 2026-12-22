// The gold "!" on a tab, a page switch, a section or a single thing:
// something new there, or something that waits for you (new-marks.ts).
// Gold, so it never reads as the red counts (shell/new-mark.css). On a tab, a
// slot of the phone's bar and a page switch it is a small gold dot in the
// corner, beside the icon or the word and never on it. On a single
// thing (an item cell, a card, a tile) it is the small one in the corner.

export function NewMark({
	className,
	thing = false,
}: {
	className?: string;
	/** The small corner mark on one item, card or tile. */
	thing?: boolean;
}) {
	const classes = ["rn-new", thing ? "rn-new--thing" : "", className ?? ""]
		.filter(Boolean)
		.join(" ");
	return (
		<span aria-label="New" className={classes} role="img">
			!
		</span>
	);
}
