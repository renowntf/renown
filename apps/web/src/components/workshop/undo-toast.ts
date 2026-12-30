// "Squad 2 removed. Undo": puts back what went, and leaves what was changed
// since as it is.

import type { PlayerMission } from "@renown/game-data";
import { toast } from "sonner";

export type Edit = (change: (mission: PlayerMission) => PlayerMission) => void;

const open = new Set<number | string>();

export function offerUndo(
	what: string,
	edit: Edit,
	putBack: (mission: PlayerMission) => PlayerMission,
	said = `${what} removed.`
): void {
	open.add(
		toast(said, {
			action: {
				label: "Undo",
				onClick: () => {
					let back = false;
					edit((mission) => {
						const next = putBack(mission);
						back = next !== mission;
						return next;
					});
					if (!back) {
						toast.error(`${what} has no place to go back to.`);
					}
				},
			},
		})
	);
}

/** The editor closes: an Undo would change nothing any more. */
export function dropUndos(): void {
	for (const id of open) {
		toast.dismiss(id);
	}
	open.clear();
}
