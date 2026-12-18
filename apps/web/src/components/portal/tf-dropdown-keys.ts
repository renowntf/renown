// The keys of the TF2 dropdown (tf-dropdown.tsx), kept apart from React so
// tests can walk them. It follows the WAI-ARIA select-only combobox: focus
// stays on the box, the list only shows which option is active.

export interface DropState {
	/** Which option the list marks, or -1. */
	active: number;
	/** Index of the chosen value, or -1 when nothing is picked yet. */
	chosen: number;
	/** How many options the list holds. */
	count: number;
	open: boolean;
}

export interface DropStep {
	active: number;
	/** The key belongs to the dropdown: stop the browser's own use of it. */
	handled: boolean;
	open: boolean;
	/** Index to choose, when the key picks an option. */
	pick: number | null;
	/** Keep the key from closing a dialog the dropdown stands in. */
	stop: boolean;
}

const PAGE = 10;

/** Where a moving key takes the active option; null for other keys. */
export function movedIndex(
	key: string,
	active: number,
	last: number
): number | null {
	switch (key) {
		case "ArrowDown":
			return Math.min(last, active + 1);
		case "ArrowUp":
			return Math.max(0, active - 1);
		case "PageDown":
			return Math.min(last, active + PAGE);
		case "PageUp":
			return Math.max(0, active - PAGE);
		case "End":
			return last;
		case "Home":
			return 0;
		default:
			return null;
	}
}

/** The option a closed list opens on: the chosen one, else the first. */
export function openingIndex(state: DropState): number {
	return state.chosen >= 0 ? state.chosen : 0;
}

/** What one key press does to the dropdown. */
export function dropdownKey(state: DropState, key: string): DropStep {
	const idle: DropStep = {
		active: state.active,
		handled: false,
		open: state.open,
		pick: null,
		stop: false,
	};
	if (state.count === 0) {
		return idle;
	}
	const moved = movedIndex(key, state.active, state.count - 1);
	if (moved !== null) {
		return state.open
			? { ...idle, active: moved, handled: true }
			: { ...idle, active: openingIndex(state), handled: true, open: true };
	}
	if (key === "Enter" || key === " ") {
		return state.open
			? {
					...idle,
					handled: true,
					open: false,
					pick: state.active >= 0 ? state.active : null,
				}
			: { ...idle, active: openingIndex(state), handled: true, open: true };
	}
	if (key === "Escape" && state.open) {
		return { ...idle, handled: true, open: false, stop: true };
	}
	if (key === "Tab" && state.open) {
		// Tab leaves without picking, as a native select does.
		return { ...idle, open: false };
	}
	return idle;
}

/**
 * Type to jump: the first option after `from` whose label starts with what
 * was typed, wrapping round; -1 when none does. Typing one letter again
 * steps through the options that start with it.
 */
export function typeaheadIndex(
	labels: readonly string[],
	typed: string,
	from: number
): number {
	const query = typed.toLowerCase();
	if (!query || labels.length === 0) {
		return -1;
	}
	const first = query.charAt(0);
	const repeat = [...query].every((letter) => letter === first);
	// A fresh word may stay on the active option; a repeated letter moves on.
	const start = repeat ? from + 1 : Math.max(from, 0);
	for (let step = 0; step < labels.length; step++) {
		const index = (start + step) % labels.length;
		const label = labels[index]?.toLowerCase() ?? "";
		if (label.startsWith(query) || (repeat && label.startsWith(first))) {
			return index;
		}
	}
	return -1;
}

/**
 * Where the phone's drawer scrolls to show the chosen row: centred in the
 * drawer, never above the first row. The browser stops it at the last row.
 */
export function rowScrollTop({
	bodyHeight,
	rowHeight,
	rowTop,
}: {
	bodyHeight: number;
	rowHeight: number;
	/** The row's top inside the scrolling body's content. */
	rowTop: number;
}): number {
	return Math.max(0, rowTop - (bodyHeight - rowHeight) / 2);
}

/**
 * One printable character that types into the list, or null. Space opens the
 * list or picks, except in the middle of a word being typed ("stock m").
 */
export function typedCharacter(
	event: {
		altKey: boolean;
		ctrlKey: boolean;
		key: string;
		metaKey: boolean;
	},
	typing = false
): string | null {
	if (event.altKey || event.ctrlKey || event.metaKey) {
		return null;
	}
	if (event.key === " ") {
		return typing ? " " : null;
	}
	return event.key.length === 1 ? event.key : null;
}
