// The tags of the published API, in the order the reference lists them.
// Each one has its file of operations in ./operations.

export const TAGS = [
	{
		description:
			"Whether the API is up, and this document. No session needed, safe to cache.",
		name: "Status",
	},
	{
		description:
			"The main menu's boards: the public bootstrap, the signed-in portal, playlists, servers and activity.",
		name: "Portal",
	},
	{
		description:
			"A merc's own profile: badges, stat displays, the spell shop, the showcase shelf and the shown country.",
		name: "Profile",
	},
	{
		description:
			"The lobby every visitor sees and the queue a signed-in player waits in, with their matchmaking settings.",
		name: "Queue",
	},
	{
		description:
			"Parties of Steam friends: invites, requests, the leader's playlist pick and queueing together.",
		name: "Party",
	},
	{
		description:
			"Signing up before the servers open, the recruitment drive and its call-up codes.",
		name: "Enlistment",
	},
	{
		description:
			"Matches in progress on the live servers, the live counts, and the event stream that pushes changes to an open page.",
		name: "Live",
	},
	{
		description:
			"The global chat every merc on the site and on the servers shares: read it, post a line and report one.",
		name: "Chat",
	},
	{
		description:
			"Leaderboards, match records, run history and the MvM statistics boards.",
		name: "Records",
	},
	{
		description: "Timed runs: the speedrun boards, rankings and single runs.",
		name: "Timed runs",
	},
	{
		description:
			"Progress a merc earns by playing: achievements, class mastery, class clears, levels, the Collector book and service badges.",
		name: "Progress",
	},
	{
		description: "Weapon records and the robots a merc has fought.",
		name: "Arsenal",
	},
	{
		description: "Gauntlet perk picks between waves and the Gauntlet board.",
		name: "Gauntlet",
	},
	{
		description: "Contract rotation boards and rerolls.",
		name: "Contracts",
	},
	{
		description:
			"The season pass, its rewards and the community goals of the season.",
		name: "Seasons",
	},
	{
		description:
			"Seasonal events: birthdays, daily duty and surges of double rewards.",
		name: "Events",
	},
	{
		description:
			"The Mann Co. catalog of cosmetics bought with earned metal, and what a merc wears.",
		name: "Cosmetics",
	},
	{
		description: "Class loadouts as Steam and the game servers report them.",
		name: "Loadout",
	},
	{
		description: "Ratings of matches, missions and maps.",
		name: "Ratings",
	},
	{
		description: "A merc's notifications: read, dismiss and list them.",
		name: "Notifications",
	},
	{
		description:
			"Promotions the site and the game servers show, and the clicks on them.",
		name: "Promotions",
	},
	{
		description: "Game balance values the site shows to players.",
		name: "Tunables",
	},
	{
		description:
			"Linking a merc's Discord account with a one-time code from the Renown bot, and unlinking it.",
		name: "Discord",
	},
] as const;

export type TagName = (typeof TAGS)[number]["name"];
