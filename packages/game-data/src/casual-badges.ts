// The Casual badge art the season levels wear.

export interface CasualBadgeAsset {
	grade: string;
	imageUrl: string;
	sourceUrl: string;
	tier: number;
}

export interface SeasonLevelBadge extends CasualBadgeAsset {
	level: number;
}

/** One Casual tier shell: `image` is its path under the wiki's images. */
function casualTierBadge(tier: number, image: string): CasualBadgeAsset {
	return {
		grade: "Casual tier",
		imageUrl: `https://wiki.teamfortress.com/w/images/${image}/Casual_Mode_Tier${tier}.png`,
		sourceUrl: `https://wiki.teamfortress.com/wiki/File:Casual_Mode_Tier${tier}.png`,
		tier,
	};
}

// Valve's extracted Casual badge art is published on the official TF2 Wiki.
// The wiki has the prestige shells for tiers 2–8; the season uses those shells
// as visual milestones while keeping its own 100-level progression.
export const CASUAL_BADGE_ASSETS: readonly CasualBadgeAsset[] = [
	casualTierBadge(2, "7/70"),
	casualTierBadge(3, "4/49"),
	casualTierBadge(4, "6/60"),
	casualTierBadge(5, "2/22"),
	casualTierBadge(6, "d/d4"),
	casualTierBadge(7, "7/74"),
	casualTierBadge(8, "b/b2"),
];

const SEASON_BADGE_GRADES = [
	"Civilian Grade",
	"Freelance Grade",
	"Mercenary Grade",
	"Commando Grade",
] as const;

export function getSeasonLevelBadge(level: number): SeasonLevelBadge {
	const safeLevel = Math.min(100, Math.max(1, Math.floor(level)));
	// The season pass uses the exact 25-level Casual grade bands. The
	// official wiki does not publish a Tier 1 shell, so the Civilian band uses
	// the lowest available Tier 2 artwork and then advances one shell per band.
	const badgeTier = Math.min(8, 2 + Math.floor((safeLevel - 1) / 25));
	const asset = CASUAL_BADGE_ASSETS.find((entry) => entry.tier === badgeTier);
	if (!asset) {
		throw new Error(
			`Casual badge asset is not registered for tier ${badgeTier}`
		);
	}
	return {
		...asset,
		grade:
			SEASON_BADGE_GRADES[Math.min(3, Math.floor((safeLevel - 1) / 25))] ??
			SEASON_BADGE_GRADES[0],
		level: safeLevel,
	};
}
