// What the Enlist page (renown.tf/enlist) says of itself: its description and
// its link preview. Until the servers open it takes people on the list, with
// the recruitment drive. Once play is open there is no list to join and no
// drive, so it calls people to sign in and play.

export interface EnlistWords {
	/** The line on the preview picture. */
	card: string;
	description: string;
	kicker: string;
	stamp: string;
	title: string;
}

export function enlistWords(open: boolean, season: string): EnlistWords {
	return open
		? {
				card: "The servers are open. Sign in with Steam, earn XP and call up your squad.",
				description: `Join Renown ${season}, co-op MvM for TF2: the servers are open. Sign in with Steam, earn XP and call up your squad.`,
				kicker: "Mann Co. needs mercenaries",
				stamp: "Servers open",
				title: `Join ${season}`,
			}
		: {
				card: "Hold your place, earn XP and call up your squad.",
				description: `Enlist for Renown ${season}, co-op MvM for TF2: sign in with Steam to hold your place, earn XP and call up your squad.`,
				kicker: "Mann Co. recruitment drive",
				stamp: "Now enlisting",
				title: `Enlist for ${season}`,
			};
}
