// What the squad lineup (squad-lineup.tsx) stands up: its mercs, its open
// places and what a click on a plate can do. No markup here.

/** A stock MvM team: what a party stands until it grows past six. */
export const LINEUP_MAX = 6;
/** The end screen stands the whole squad, up to the larger modes' ten. */
export const LINEUP_SQUAD_MAX = 10;

/** `ready` is the green check of a merc in the server, `readied` a member
 * who readied up before the queue, `waiting` the plain word of one the party
 * still waits for. Both `ready` and `readied` raise the merc's plate in green
 * (squad-plates.css, squad-heads.css). The queue itself has no badge: its
 * clock says it (#106). */
export type LineupTone = "ready" | "readied" | "away" | "held" | "waiting";

export interface LineupStat {
	label: string;
	value: string;
}

/** One line of a plate's menu: "Make party leader", "Kick from party". */
export interface LineupAction {
	danger?: boolean;
	disabled?: boolean;
	key: string;
	label: string;
	run: () => void;
}

export interface LineupMerc {
	/** What a click on the merc's plate offers; none leaves it still. */
	actions?: readonly LineupAction[];
	avatarUrl?: string | null;
	/** Any spelling of a TF2 class. Null or unknown names no class and
	 * stands as the class the squad lacks most (lineup-columns.ts). */
	classId: string | null;
	displayName: string;
	key: string;
	leader?: boolean;
	/**
	 * Small by the name: the merc's own ping limit when it keeps the party
	 * from a match ("Limit 80", matchmaking settings).
	 */
	limitNote?: string | null;
	mvp?: boolean;
	/** One line of praise: "Most healing". */
	ribbon?: string | null;
	stats?: readonly LineupStat[];
	status?: { label: string; tone: LineupTone } | null;
	/** Finds the merc's TF2 loadout, and their equipped look. */
	steamId?: string | null;
	you?: boolean;
}

export interface LineupOpenSlot {
	/** What a click on an invite's plate offers: "Withdraw invite". */
	actions?: readonly LineupAction[];
	key: string;
	/** The second line: who was invited, for an invite still out. */
	note?: string;
	/** An empty place the reader can fill: the plus over its plate is the
	 * Invite button. */
	onInvite?: () => void;
	/** An invite still out: the plate shows it waiting. */
	pending?: boolean;
}
