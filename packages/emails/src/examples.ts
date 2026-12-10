// EXAMPLE DATA ONLY. Made-up mercs, codes and numbers for previews and
// tests. Never send these to a real person.

// The season's name is the season config's, as the API would pass it. The
// path is relative because this package does not depend on game-data.
import { DEFAULT_SEASON } from "../../game-data/src/season-config";
import type { AchievementData } from "./templates/achievement";
import type { BirthdayData } from "./templates/birthday";
import type { ConfirmEmailData } from "./templates/confirm-email";
import type { EnlistedData } from "./templates/enlisted";
import type { MonthlyReportData } from "./templates/monthly-report";
import type { PartyInviteData } from "./templates/party-invite";
import type { ReceiptData } from "./templates/receipt";
import type { ReferralCreditData } from "./templates/referral-credit";
import type { SeasonRecapData } from "./templates/season-recap";
import type { ServersOpenData } from "./templates/servers-open";
import type { EmailContext } from "./types";

/** EXAMPLE context for previews. */
export const EXAMPLE_CONTEXT: EmailContext = {
	preferencesUrl: "https://renown.tf/settings/email?token=EXAMPLE",
	recipientName: "Pootis Pete",
	siteUrl: "https://renown.tf",
	unsubscribeUrl: "https://renown.tf/unsubscribe?token=EXAMPLE",
};

const EXAMPLE_STEAM_ID = "76561198000000001";

const confirmEmail: ConfirmEmailData = {
	code: "7KQ4RX",
	confirmUrl: "https://renown.tf/confirm-email?token=EXAMPLE",
	email: "pete@example.com",
	expiresInMinutes: 60,
};

const enlisted: EnlistedData = {
	bankedXp: 600,
	callUpCode: "PETE-1204",
	opensOn: null,
	recruitNumber: 1204,
	seasonName: DEFAULT_SEASON.label,
};

const serversOpen: ServersOpenData = {
	bankedXp: 2350,
	earlyRewards: [
		"Founding Merc badge",
		"Recruit number plate",
		"Day One Ready badge",
	],
	regions: ["Europe (Frankfurt)", "North America East (Virginia)"],
	seasonName: DEFAULT_SEASON.label,
	startingLevel: 4,
};

const receipt: ReceiptData = {
	lines: [
		{
			detail: "Cosmetic, Heavy",
			kind: "item",
			metalScrap: 30,
			name: "Officer's Ushanka",
			quality: "unique",
		},
		{
			detail: "Counts robots destroyed",
			kind: "item",
			metalScrap: 45,
			name: "Minigun Kill Counter",
			quality: "strange",
		},
		{
			detail: "Effect: Burning Flames",
			kind: "item",
			metalScrap: 207,
			name: "Team Captain",
			quality: "unusual",
		},
		{
			detail: "Season 12, one month",
			kind: "pass",
			name: "Renown Season Pass",
			usdCents: 499,
		},
	],
	metalBalanceScrap: 131,
	orderId: "MC-0042-7781",
	paidWith: "Visa ending 4242, through Polar",
	purchasedAt: "29 November 2026, 18:04 UTC",
};

const partyInvite: PartyInviteData = {
	difficulty: "Advanced",
	expiresInMinutes: 30,
	inviterName: "Saxton's Nephew",
	joinUrl: "/play?party=EXAMPLE",
	mapId: "mvm_mannworks",
	mapName: "Mannworks",
	maxSize: 6,
	missionName: "Metro Malice",
	squad: ["Saxton's Nephew", "MedicMain_04", "Engie Steve"],
};

const birthday: BirthdayData = {
	crateDays: 7,
	gifts: [
		{
			label: "Party Hat",
			quality: "unique",
			what: "A paper cone with a pom-pom, worn on your avatar.",
		},
		{
			label: "Birthday Boost",
			quality: "unique",
			what: "Double XP for 24 hours from the moment you open the crate.",
		},
		{
			label: "3 Refined Metal",
			quality: "unique",
			what: "For the Mann Co. Catalog.",
		},
	],
	nth: 1,
};

const referralCredit: ReferralCreditData = {
	callUpCode: "PETE-1204",
	friendName: "Bonk Boy Barry",
	milestoneReached: "Recruiter badge",
	nextMilestone: { friends: 3, reward: "The title Squad Leader" },
	reason: "enlisted",
	totalFriends: 1,
	totalXp: 1100,
	xpBanked: 500,
};

const achievement: AchievementData = {
	awards: [
		{
			description: "Destroy 250 giant robots.",
			kind: "coin",
			name: "Giant Slayer",
			tier: "silver",
			xp: 500,
		},
		{
			description: "Finish a mission without a single bomb reset.",
			kind: "medal",
			name: "Hold the Line",
			xp: 250,
		},
		{
			description: "Bring in 3 friends with your call-up link.",
			kind: "title",
			name: "Squad Leader",
		},
	],
	coinsOnRecord: { have: 34, total: 120 },
	recordsPageOpen: false,
	steamId: EXAMPLE_STEAM_ID,
};

const monthlyReport: MonthlyReportData = {
	activity: {
		giantsDestroyed: 187,
		hoursPlayed: 31,
		missionsCleared: 23,
		missionsPlayed: 27,
		robotsDestroyed: 14_820,
		tanksDestroyed: 29,
		wavesCleared: 164,
	},
	awards: [
		{
			description: "Destroy 250 giant robots.",
			kind: "coin",
			name: "Giant Slayer",
			tier: "silver",
		},
		{
			description: "Destroy 25 Tanks.",
			kind: "coin",
			name: "Tank Buster",
			tier: "bronze",
		},
		{
			description: "Reset the bomb 100 times.",
			kind: "coin",
			name: "Hatch Guardian",
			tier: "gravel",
		},
		{
			description: "Finish every wave of a season mission.",
			kind: "medal",
			name: "Season Finisher",
		},
	],
	bestRun: {
		boardName: "Mannworks, Advanced",
		difficulty: "Advanced",
		mapId: "mvm_mannworks",
		mapName: "Mannworks",
		missionName: "Metro Malice",
		place: 3,
		seconds: 1122,
	},
	leaderboards: [
		{ boardName: "Mannworks Advanced, fastest run", place: 3, value: "18:42" },
		{ boardName: "Tanks destroyed, November", place: 2, value: "29 Tanks" },
	],
	masteryGains: [
		{ classId: "heavy", numeral: "III", rank: "Veteran" },
		{ classId: "medic", numeral: "II", rank: "Regular" },
	],
	monthLabel: "November 2026",
	mostPlayedClass: { classId: "heavy", hours: 13, share: 0.41 },
	newSeason: {
		endsOn: "31 December",
		headline:
			"Winter on the front: Coal Town gets the snow, and a new contract track for every class. Fresh leaderboards from day one.",
		name: "Season 12",
		path: "/contracts",
		startsOn: "1 December",
	},
	nextGoals: [
		{
			current: 22,
			label: "Tank Buster, Silver",
			reward: "+500 XP and the Silver coin",
			target: 50,
			unit: "Tanks",
		},
		{
			current: 3,
			label: "Heavy mastery, rank IV",
			reward: "+1,000 XP and the title Heavy Specialist",
			target: 5,
			unit: "contracts",
		},
		{
			current: 840,
			label: "Credit Runner, Bronze",
			reward: "+250 XP and the Bronze coin",
			target: 1000,
			unit: "credits",
		},
	],
	recordsPageOpen: false,
	steamId: EXAMPLE_STEAM_ID,
	xp: {
		earned: 12_480,
		levelEnd: 22,
		levelStart: 14,
		progress: 0.68,
		seasonName: "Season 11",
	},
};

const monthlyReportQuiet: MonthlyReportData = {
	activity: {
		giantsDestroyed: 0,
		missionsCleared: 0,
		missionsPlayed: 0,
		robotsDestroyed: 0,
		tanksDestroyed: 0,
		wavesCleared: 0,
	},
	monthLabel: "November 2026",
	newSeason: monthlyReport.newSeason,
	nextGoals: [
		{
			current: 41,
			label: "Giant Slayer, Bronze",
			reward: "+250 XP and the Bronze coin",
			target: 50,
			unit: "giants",
		},
	],
	recordsPageOpen: false,
	steamId: EXAMPLE_STEAM_ID,
	whatsNew: [
		"Rottenburg is back in the playlist, with a Tank that does not stop for anyone.",
		"Class mastery contracts for all nine classes.",
		"Squad invites: send a friend a link and they land in your lobby.",
	],
	xp: {
		earned: 0,
		levelEnd: 9,
		levelStart: 9,
		progress: 0.2,
		seasonName: "Season 11",
	},
};

const seasonRecap: SeasonRecapData = {
	endedSeason: "Season 11",
	next: {
		changes: [
			"A new contract track for every class, five ranks each.",
			"Coal Town in the snow, on Advanced and Expert.",
			"Fresh leaderboards. Everyone starts at zero.",
		],
		endsOn: "31 December",
		featuredMapId: "mvm_coaltown",
		featuredMapName: "Coal Town",
		headline:
			"Winter on the front. One calendar month, a fresh level track, and a cold welcome from Gray Mann.",
		name: "Season 12",
		path: "/contracts",
		startsOn: "1 December",
	},
	recap: {
		bestPlace: { boardName: "Mannworks Advanced", place: 3 },
		coinsEarned: 9,
		finalLevel: 22,
		missionsCleared: 23,
		robotsDestroyed: 14_820,
		titles: ["Squad Leader", "Heavy Veteran"],
		xpEarned: 12_480,
	},
	recordsPageOpen: false,
	steamId: EXAMPLE_STEAM_ID,
};

/** EXAMPLE DATA ONLY: one example per template id. */
export const EMAIL_EXAMPLES = {
	achievement,
	birthday,
	"confirm-email": confirmEmail,
	enlisted,
	"monthly-report": monthlyReport,
	"party-invite": partyInvite,
	receipt,
	"referral-credit": referralCredit,
	"season-recap": seasonRecap,
	"servers-open": serversOpen,
};

/** EXAMPLE DATA ONLY: extra variants worth previewing. */
export const EMAIL_EXAMPLE_VARIANTS = {
	"achievement-single": {
		data: {
			...achievement,
			awards: achievement.awards.slice(0, 1),
		} satisfies AchievementData,
		id: "achievement",
	},
	"monthly-report-quiet": { data: monthlyReportQuiet, id: "monthly-report" },
	"season-announcement": {
		data: { ...seasonRecap, recap: null } satisfies SeasonRecapData,
		id: "season-recap",
	},
} as const;
