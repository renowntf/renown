// The recruitment drive: contracts for the waitlist, before the servers open.
// Enlisted mercs bank XP by reporting for duty each day, bringing friends in
// and filling in their papers. The XP is paid into the season level (the
// season config's, DEFAULT_SEASON). Every reward is earned, never sold, and
// none of them touch combat: XP, titles, badges and a profile banner.

import { LAUNCH_UPDATE } from "./launch-update";
import { DEFAULT_SEASON_PARTS } from "./season-config";

const SEASON = DEFAULT_SEASON_PARTS.season;

/** Orders done once each, on the site. */
export type RecruitOrderId =
	| "enlist"
	| "steam"
	| "region"
	| "notice"
	| "season-update"
	| "call-up";

export interface RecruitOrder {
	/** How the site sees it done. */
	how: string;
	/** Where to go to do it, when it is done somewhere else. */
	href?: string;
	id: RecruitOrderId;
	task: string;
	title: string;
	xp: number;
}

export const RECRUIT_ORDERS: readonly RecruitOrder[] = [
	{
		how: "Done the moment you enlist.",
		id: "enlist",
		task: `Sign up for ${SEASON} and get your recruit number.`,
		title: "Sign the papers",
		xp: 250,
	},
	{
		how: "Sign in with Steam once.",
		id: "steam",
		task: "Link a Steam account, so you can join a server on day one.",
		title: "Show your dog tags",
		xp: 250,
	},
	{
		how: "Pick one on your enlistment form.",
		id: "region",
		task: "Say where you play, so the first servers go up near you.",
		title: "Pick your front",
		xp: 100,
	},
	{
		how: "Tick the box on your enlistment form.",
		id: "notice",
		task: "Ask for the email that says the servers are open.",
		title: "Wait by the radio",
		xp: 100,
	},
	{
		how: "Open the update page.",
		href: LAUNCH_UPDATE.href,
		id: "season-update",
		task: `Read ${LAUNCH_UPDATE.shortName} update page: the playlists, the robots, the rules.`,
		title: "Read the briefing",
		xp: 100,
	},
	{
		how: "Copy or share your call-up link.",
		id: "call-up",
		task: "Send your call-up link to a friend.",
		title: "Send a call-up",
		xp: 100,
	},
];

/** Reporting for duty: once a day, and a streak that pays more. */
export const CHECK_IN_XP = 50;

export interface StreakReward {
	days: number;
	reward: string;
	xp: number;
}

export const CHECK_IN_STREAKS: readonly StreakReward[] = [
	{ days: 3, reward: "+100 XP", xp: 100 },
	{ days: 7, reward: "+300 XP and the Early Bird badge", xp: 300 },
	{ days: 14, reward: "+600 XP", xp: 600 },
	{ days: 30, reward: "+1,000 XP and the title Day One", xp: 1000 },
];

/** Friends who enlist with your call-up link. */
export const REFERRAL_XP = 500;
/** More for each of them who also links Steam. */
export const REFERRAL_STEAM_XP = 250;
/** Friends past this many still count for milestones, but pay no more XP. */
export const REFERRAL_XP_CAP = 25;

export interface ReferralMilestone {
	friends: number;
	reward: string;
}

export const REFERRAL_MILESTONES: readonly ReferralMilestone[] = [
	{ friends: 1, reward: "The Recruiter badge" },
	{ friends: 3, reward: "The title Squad Leader" },
	{ friends: 5, reward: "A recruitment poster banner for your profile" },
	{ friends: 10, reward: "The title Drill Sergeant" },
	{ friends: 25, reward: "The Mann Co. Headhunter medal" },
];

/** What the API says about one merc's drive. */
export interface RecruitDrive {
	checkIns: {
		/** The longest streak so far: streak rewards stay paid. */
		best: number;
		/** The days in a row, up to today or yesterday. */
		streak: number;
		/** Days reported in total. */
		total: number;
		/** True when today is already reported. */
		today: boolean;
	};
	/** One-time orders done. */
	done: readonly RecruitOrderId[];
	referrals: {
		/** The merc's own call-up code, for the link. */
		code: string;
		/** Friends who enlisted with it. */
		enlisted: number;
		/** Of those, how many linked Steam. */
		steam: number;
	};
}

/** XP the drive has banked so far. */
export function recruitXp(drive: RecruitDrive): number {
	const orders = RECRUIT_ORDERS.filter((order) =>
		drive.done.includes(order.id)
	).reduce((sum, order) => sum + order.xp, 0);
	const daily = drive.checkIns.total * CHECK_IN_XP;
	const best = Math.max(drive.checkIns.best, drive.checkIns.streak);
	const streaks = CHECK_IN_STREAKS.filter((entry) => best >= entry.days).reduce(
		(sum, entry) => sum + entry.xp,
		0
	);
	const friends = Math.min(drive.referrals.enlisted, REFERRAL_XP_CAP);
	const steam = Math.min(drive.referrals.steam, REFERRAL_XP_CAP);
	return (
		orders + daily + streaks + friends * REFERRAL_XP + steam * REFERRAL_STEAM_XP
	);
}

/** The next streak reward, or null past the last. */
export function nextStreak(streak: number): StreakReward | null {
	return CHECK_IN_STREAKS.find((entry) => entry.days > streak) ?? null;
}

/** The next referral milestone, or null past the last. */
export function nextReferral(friends: number): ReferralMilestone | null {
	return REFERRAL_MILESTONES.find((entry) => entry.friends > friends) ?? null;
}

/**
 * The call-up link for a code: a short address with its own link preview.
 * The old form, /enlist?by=CODE, still works.
 */
export function callUpPath(code: string): string {
	return `/join/${encodeURIComponent(code)}`;
}

// ---------- Early rewards: what opening day hands out ----------
//
// Everything a merc earns before the servers open, in TF2's Genuine quality:
// the quality Valve gives to items from promotions and early events.

export type EarlyRewardKind = "badge" | "banner" | "medal" | "plate" | "title";

/** How an early reward is earned. */
export type EarlyRewardRule =
	| { kind: "enlisted" }
	| { kind: "steam" }
	| { days: number; kind: "streak" }
	| { friends: number; kind: "friends" };

export interface EarlyReward {
	/** How to earn it, read as a line. */
	how: string;
	id: string;
	kind: EarlyRewardKind;
	label: string;
	rule: EarlyRewardRule;
	/** What it is or does. */
	what: string;
}

/** TF2's Genuine quality colour. */
export const GENUINE_GREEN = "#4d7455";

export const EARLY_REWARDS: readonly EarlyReward[] = [
	{
		how: "Enlist before the servers open.",
		id: "founding-merc",
		kind: "badge",
		label: "Founding Merc",
		rule: { kind: "enlisted" },
		what: "A badge only the first recruits will ever wear.",
	},
	{
		how: "Enlist before the servers open.",
		id: "recruit-plate",
		kind: "plate",
		label: "Recruit number plate",
		rule: { kind: "enlisted" },
		what: "Your recruit number, shown on your profile for good.",
	},
	{
		how: "Link Steam before the servers open.",
		id: "day-one-ready",
		kind: "badge",
		label: "Day One Ready",
		rule: { kind: "steam" },
		what: "A badge for mercs set to join a server the moment it opens.",
	},
	{
		how: "Report for duty 7 days in a row.",
		id: "early-bird",
		kind: "badge",
		label: "Early Bird",
		rule: { days: 7, kind: "streak" },
		what: "A badge for showing up every day of a week.",
	},
	{
		how: "Report for duty 30 days in a row.",
		id: "title-day-one",
		kind: "title",
		label: "Day One",
		rule: { days: 30, kind: "streak" },
		what: "A title under your name.",
	},
	{
		how: "Bring in 1 friend with your call-up link.",
		id: "recruiter",
		kind: "badge",
		label: "Recruiter",
		rule: { friends: 1, kind: "friends" },
		what: "A badge for your first recruit.",
	},
	{
		how: "Bring in 3 friends.",
		id: "title-squad-leader",
		kind: "title",
		label: "Squad Leader",
		rule: { friends: 3, kind: "friends" },
		what: "A title under your name.",
	},
	{
		how: "Bring in 5 friends.",
		id: "poster-banner",
		kind: "banner",
		label: "Recruitment poster banner",
		rule: { friends: 5, kind: "friends" },
		what: "The recruitment poster across the top of your profile.",
	},
	{
		how: "Bring in 10 friends.",
		id: "title-drill-sergeant",
		kind: "title",
		label: "Drill Sergeant",
		rule: { friends: 10, kind: "friends" },
		what: "A title under your name.",
	},
	{
		how: "Bring in 25 friends.",
		id: "headhunter-medal",
		kind: "medal",
		label: "Mann Co. Headhunter",
		rule: { friends: 25, kind: "friends" },
		what: "A medal for the Collector's Book, never given out again.",
	},
];

/** Whether a merc has earned an early reward. */
export function earlyRewardEarned(
	reward: EarlyReward,
	drive: RecruitDrive,
	enlistment: { steam: boolean }
): boolean {
	const { rule } = reward;
	switch (rule.kind) {
		case "enlisted":
			return true;
		case "steam":
			return enlistment.steam;
		case "streak":
			return Math.max(drive.checkIns.best, drive.checkIns.streak) >= rule.days;
		case "friends":
			return drive.referrals.enlisted >= rule.friends;
		default:
			return false;
	}
}
