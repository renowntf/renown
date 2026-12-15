export const RECRUIT_DRIVES = "renown_recruit_drives";
export const RECRUIT_PAYOUTS = "renown_recruit_payouts";
export const ENLISTMENTS = "renown_enlistments";

const DAY_MS = 86_400_000;
/** Orders the site may claim; the API checks the others itself. */
export const CLAIMABLE_ORDERS = ["call-up", "season-update"] as const;
export type ClaimableOrder = (typeof CLAIMABLE_ORDERS)[number];

export interface StoredRecruitDrive {
	/** The account ID, as in `renown_enlistments`. */
	_id: string;
	/** The days reported, counted. */
	checkInTotal: number;
	/** The UTC day number of the last report, or -1. */
	lastCheckInDay: number;
	/** Days in a row ending on `lastCheckInDay`. */
	streak: number;
	bestStreak: number;
	/** Orders the site claimed. */
	claimed: ClaimableOrder[];
	updatedAt: Date;
}

/** One merc's finished drive: its XP counts at once, and a game server takes
 * it into its own count once. */
export interface StoredRecruitPayout {
	/** The account ID. */
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
	/** Early rewards earned, by id (badges, titles, banner, medal). */
	rewards: string[];
	steamId: string;
	struckAt: Date;
	xp: number;
}

/** What a game server is told to pay. */
export interface RecruitPayout {
	/** The early rewards earned, by name. */
	rewards: string[];
	xp: number;
}

/** The UTC day number of a moment. */
export function utcDay(now: number): number {
	return Math.floor(now / DAY_MS);
}
