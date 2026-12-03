// TF2's Strange ranks, the titles a merc climbs by destroying robots.

/** TF2's Strange ranks; Renown counts 10 robots as one Strange kill. */
export const STRANGE_RANKS: readonly [number, string][] = [
	[0, "Strange"],
	[10, "Unremarkable"],
	[25, "Scarcely Lethal"],
	[45, "Mildly Menacing"],
	[70, "Somewhat Threatening"],
	[100, "Uncharitable"],
	[135, "Notably Dangerous"],
	[175, "Sufficiently Lethal"],
	[225, "Truly Feared"],
	[275, "Spectacularly Lethal"],
	[350, "Gore-Spattered"],
	[500, "Wicked Nasty"],
	[750, "Positively Inhumane"],
	[999, "Totally Ordinary"],
	[1000, "Face-Melting"],
	[1500, "Rage-Inducing"],
	[2500, "Server-Clearing"],
	[5000, "Epic"],
	[7500, "Legendary"],
	[7616, "Australian"],
	[8500, "Hale's Own"],
];

/** Robots destroyed per Strange kill. */
export const ROBOTS_PER_STRANGE_KILL = 10;
