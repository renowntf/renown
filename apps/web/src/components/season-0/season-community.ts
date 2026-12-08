// The community maps the season update page shows: the Workshop maps of the
// season lineups (game-data season-community-maps.ts) that are in the pool
// by the season in force, read from the season config. Only maps with a
// picture on the site.

import {
	DEFAULT_SEASON,
	findWorkshopMap,
	SEASON_MAP_LINEUPS,
	type SeasonConfig,
} from "@renown/game-data";

export interface CommunityMap {
	id: string;
	image: string;
	label: string;
}

export function communityMapsOfSeason(
	season: Pick<SeasonConfig, "number"> = DEFAULT_SEASON
): CommunityMap[] {
	return SEASON_MAP_LINEUPS.filter((lineup) => lineup.season <= season.number)
		.flatMap((lineup) => lineup.mapIds)
		.flatMap((id) => {
			const map = findWorkshopMap(id);
			return map?.image ? [{ id, image: map.image, label: map.label }] : [];
		});
}
