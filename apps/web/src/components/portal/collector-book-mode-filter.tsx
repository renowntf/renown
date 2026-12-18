// The mode filter of the Map stamps and Enemies chapters: one chip per game
// mode the chapter's entries come from, to read the chapter one mode at a
// time. A chapter with entries from one mode or none shows no filter.

import { type BookMode, bookModesOf } from "./collector-book-modes";
import type { BookItem, BookSet } from "./collector-book-types";
import { Chip } from "./contracts-view-controls";

/** The sets with only the entries of this mode, and no empty set. All of
 * them when no mode is picked. */
export function setsOfMode(
	sets: readonly BookSet[],
	mode: BookMode | null
): readonly BookSet[] {
	if (!mode) {
		return sets;
	}
	return sets
		.map((set) => ({
			...set,
			items: set.items.filter((item) => item.modes?.includes(mode)),
		}))
		.filter((set) => set.items.length > 0);
}

export function ModeFilter({
	items,
	mode,
	onPick,
}: {
	items: readonly BookItem[];
	mode: BookMode | null;
	onPick: (mode: BookMode | null) => void;
}) {
	const modes = bookModesOf(items);
	if (modes.length < 2) {
		return null;
	}
	return (
		<div className="cb-modes">
			<span className="cb-modes__label" id="cb-modes-label">
				Mode
			</span>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
			<div aria-labelledby="cb-modes-label" className="rn-picks" role="group">
				<Chip
					count={items.length}
					on={mode === null}
					onPress={() => onPick(null)}
				>
					Every mode
				</Chip>
				{modes.map((option) => (
					<Chip
						count={
							items.filter((item) => item.modes?.includes(option.id)).length
						}
						key={option.id}
						on={mode === option.id}
						onPress={() => onPick(mode === option.id ? null : option.id)}
					>
						{option.label}
					</Chip>
				))}
			</div>
		</div>
	);
}
