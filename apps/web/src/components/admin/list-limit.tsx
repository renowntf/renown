// Under a list that stops at its newest rows: that it does, so nobody takes
// it for all there is.

/** "The newest 50. Older ones are not shown."; nothing for a shorter list. */
export function ListLimit({
	max,
	shown,
}: Readonly<{ max: number; shown: number }>) {
	return shown >= max ? (
		<p className="admin-section__note rn-staff__more">
			The newest {max}. Older ones are not shown.
		</p>
	) : null;
}
