// Made by apps/web/scripts/map-overview.ts: do not edit by hand.
//
// The maps with an overview (public/assets/maps/overview/<map>.webp): the
// map from straight above, textured, over the same patch as its radar
// picture (live-radar-maps.generated.ts), at this size in pixels.

export const OVERVIEW_MAPS: Readonly<
	Record<string, { height: number; width: number }>
> = {
	cp_badlands: { height: 2048, width: 1095 },
	cp_foundry: { height: 2048, width: 536 },
	ctf_2fort: { height: 2048, width: 1362 },
	koth_viaduct: { height: 2048, width: 733 },
	mvm_area_52_rc4: { height: 2048, width: 1994 },
	mvm_badwater_final: { height: 2048, width: 1776 },
	mvm_bigrock: { height: 2048, width: 1004 },
	mvm_coaltown: { height: 2048, width: 1189 },
	mvm_coastrock_rc3: { height: 1739, width: 2048 },
	mvm_decoy: { height: 2048, width: 1288 },
	mvm_downtown_final4b: { height: 1551, width: 2048 },
	mvm_ghost_town: { height: 2048, width: 1189 },
	mvm_giza_b7: { height: 2048, width: 1907 },
	mvm_intersection: { height: 2048, width: 2042 },
	mvm_isolation_rc3: { height: 2048, width: 1919 },
	mvm_mannhattan: { height: 2048, width: 1971 },
	mvm_mannworks: { height: 2048, width: 1417 },
	mvm_meltdown_rc7: { height: 2048, width: 1423 },
	mvm_metro_rc4: { height: 2048, width: 1231 },
	mvm_newnormandy: { height: 2048, width: 846 },
	mvm_rottenburg: { height: 2048, width: 1678 },
	mvm_sequoia_rc8: { height: 1494, width: 2048 },
	mvm_spacepost_rc1b: { height: 1422, width: 2048 },
	mvm_underground_rc4: { height: 2048, width: 1003 },
	mvm_underworld_rc3: { height: 2048, width: 1022 },
	mvm_waterfront_rc4: { height: 2048, width: 1953 },
	mvm_yucatan_rc4: { height: 2048, width: 677 },
	pl_upward: { height: 2048, width: 1975 },
};
