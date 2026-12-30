// What a call-up link (renown.tf/join/NAME) says and where it leads. Until
// the servers open a friend is called to enlist, and the sender gets a
// recruiter credit. Once play is open there is nobody left to enlist and no
// credit to earn, so the same link calls the friend to play.

import { PLAY_PATH } from "@renown/game-data";

export interface CallUpWords {
	button: string;
	/** The line on the link's preview picture. */
	card: string;
	description: string;
	eyebrow: string;
	title: string;
}

export function callUpWords(open: boolean, name: string | null): CallUpWords {
	const who = name ?? "A friend";
	const title = name ? `${name} called you up` : "You've been called up";
	if (open) {
		return {
			button: "Play Renown",
			card: `${who} wants you in their squad. Sign in with Steam and play.`,
			description: `${who} called you up for Renown, co-op Mann vs. Machine for TF2. The servers are open: sign in with Steam, join their squad and earn XP.`,
			eyebrow: "Mann Co. needs you",
			title,
		};
	}
	return {
		button: "Open the recruiting office",
		card: `${who} wants you in their squad. Enlist with Steam to report for duty.`,
		description: `${who} called you up for Renown, co-op Mann vs. Machine for TF2. Enlist with Steam to ${name ? "join their squad" : "hold your place"}, earn XP and get them their recruiter credit.`,
		eyebrow: "Mann Co. recruitment drive",
		title,
	};
}

export interface NoCallUpWords {
	button: string;
	description: string;
	href: "/enlist" | typeof PLAY_PATH;
	kicker: string;
	line: string;
}

/** For a link nobody has. */
export function noCallUpWords(open: boolean): NoCallUpWords {
	return open
		? {
				button: "Play without it",
				description:
					"Nobody on Renown has this call-up link. You can still play without it.",
				href: PLAY_PATH,
				kicker: "Mann Co. needs you",
				line: "You do not need it. The servers are open, and your friend can invite you to their party once you are in.",
			}
		: {
				button: "Enlist without it",
				description:
					"Nobody on Renown has this call-up link. You can still enlist without it.",
				href: "/enlist",
				kicker: "Mann Co. recruitment drive",
				line: "You can enlist without it. Your friend gets recruiter credit only through their own link, so ask for it again first if that matters.",
			};
}
