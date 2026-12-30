// Options of the TF2 dropdown, and how its list cuts them into groups.

export interface DropdownOption<V extends string> {
	/** Options with the same group sit under one heading, in list order. */
	group?: string;
	label: string;
	value: V;
}

export interface DropdownSection<V extends string> {
	/** Index of the section's first option, unique within one list. */
	first: number;
	group: string | null;
	items: { index: number; option: DropdownOption<V> }[];
}

/** The options cut into runs of one group each, keeping their order. */
export function dropdownSections<V extends string>(
	options: readonly DropdownOption<V>[]
): DropdownSection<V>[] {
	const sections: DropdownSection<V>[] = [];
	options.forEach((option, index) => {
		const group = option.group ?? null;
		const last = sections.at(-1);
		if (last && last.group === group) {
			last.items.push({ index, option });
		} else {
			sections.push({ first: index, group, items: [{ index, option }] });
		}
	});
	return sections;
}

/** A list this long is drawn in one go. */
const SHORT_LIST = 60;
/** Rows on each side of the chosen one, and all that show when it is the first
 * or the last: a drawer half a tall tablet high has room for ten. */
const ROWS_ROUND = 10;

/**
 * The rows the phone's drawer opens with, `to` not among them: every row of a
 * short list, or those round the chosen one. A few hundred at once, such as
 * the time zones, held up the answer to the tap.
 */
export function openingRows(
	count: number,
	chosen: number
): { from: number; to: number } {
	if (count <= SHORT_LIST) {
		return { from: 0, to: count };
	}
	const middle = Math.max(0, chosen);
	return {
		from: Math.max(0, middle - ROWS_ROUND),
		to: Math.min(count, middle + ROWS_ROUND + 1),
	};
}

/** Days in a month (1 to 12). February keeps the 29th for leap-day mercs. */
export function daysInMonth(month: number): number {
	return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;
}

/** The day still on the calendar after the month changes. */
export function dayInMonth(day: number, month: number): number {
	return Math.max(1, Math.min(day, daysInMonth(month)));
}
