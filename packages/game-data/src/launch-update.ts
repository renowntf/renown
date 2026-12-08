// The launch update by name, one source for every line that means it. It is
// an update, not a season: where the season is meant, its name comes from the
// season config (season-config.ts, seasonLabelParts). Its page keeps the path
// it launched with.

export const LAUNCH_UPDATE = {
	/** The update's page on the site. */
	href: "/season-0",
	/** The full name, for a heading or a line with room for it. */
	name: "The Renown Major Update: The Foundry",
	/**
	 * The season key its items, contracts and records carry, from before the
	 * update was named (read it with seasonKeyLabel, season-config.ts).
	 */
	seasonKey: "season-0",
	/** The short name, where a line is short. */
	shortName: "The Foundry",
} as const;
