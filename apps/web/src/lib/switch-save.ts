// Saving a switch that shows its new side at once (/account). One save at a
// time per switch: a press while its save runs does nothing, or two answers
// that cross would leave the switch on a side nobody saved.

export interface SwitchSave {
	next: boolean;
	/** The side that is saved now; null when it cannot be read. */
	read: () => Promise<boolean | null>;
	/** True once the new side is saved. */
	save: (next: boolean) => Promise<boolean>;
	show: (on: boolean) => void;
}

/**
 * The saves of one group of switches. `onSaving` hears which of them are
 * being saved. The answer is false when the new side is not saved: a save
 * whose answer was lost may still have worked, so the saved side is read back.
 */
export function switchSaver<Key extends string>(
	onSaving: (saving: ReadonlySet<Key>) => void
): (key: Key, change: SwitchSave) => Promise<boolean> {
	const running = new Set<Key>();
	return async (key, { next, read, save, show }) => {
		if (running.has(key)) {
			return true;
		}
		running.add(key);
		onSaving(new Set(running));
		show(next);
		try {
			if (await save(next)) {
				return true;
			}
			const saved = (await read()) ?? !next;
			show(saved);
			return saved === next;
		} finally {
			running.delete(key);
			onSaving(new Set(running));
		}
	};
}
