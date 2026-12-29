// The example mercs' regions in the mock API (see dev-mock-api.ts), for the
// boards' region picker. EXAMPLE DATA ONLY: a country made up from the end of
// the Steam id. East Asia, South America and others stay empty, so a region
// with no runs can be seen too.

import { playerRegionOf } from "../packages/game-data/src/index";

const COUNTRIES = ["SG", "DE", "US", "MY", "GB", "AU"] as const;

/** True when the merc is in the region, or without a region asked for. */
export function mockInRegion(steamId: string, region: string | null): boolean {
	const country = COUNTRIES[Number(steamId.slice(-2)) % COUNTRIES.length];
	return !region || playerRegionOf(country) === region;
}
