// Attack on Teufort has one site, aot.titan.tf (the AOT repository's site
// folder). renown.tf/attack-on-teufort was a copy of it that drifted: other
// robot counts, other names for the charged robots, a Tank on Upward that the
// mission never sends. The address now sends a visitor to aot.titan.tf for
// good (a 308), and aot.titan.tf links back to Play for where Renown runs it.
// Renown's own rules for AOT routes (which playlists, charged robots) are on
// the docs' game-modes page. This file imports nothing, so next.config.ts and
// the test read the same rule.

/** The Attack on Teufort site. */
export const AOT_SITE_URL = "https://aot.titan.tf";

/** A permanent redirect, in the shape next.config.ts redirects() returns. */
export interface MovedAddress {
	destination: string;
	permanent: true;
	source: string;
}

export const AOT_REDIRECTS: MovedAddress[] = [
	{
		destination: `${AOT_SITE_URL}/`,
		permanent: true,
		source: "/attack-on-teufort",
	},
	{
		destination: `${AOT_SITE_URL}/`,
		permanent: true,
		source: "/attack-on-teufort/:path*",
	},
];
