// Made by apps/web/scripts/map-overview.ts: do not edit by hand.
//
// The maps with an overview (public/assets/maps/overview/<map>.webp): the
// map from straight above, textured, over the same patch as its radar
// picture (live-radar-maps.generated.ts), at this size in pixels.

export const OVERVIEW_MAPS: Readonly<
	Record<string, { height: number; width: number }>
> = {
	cp_badlands: { height: 2048, width: 1102 },
	cp_foundry: { height: 2048, width: 546 },
	ctf_2fort: { height: 2048, width: 866 },
	koth_viaduct: { height: 2048, width: 763 },
	mvm_area_52_rc4: { height: 2048, width: 1995 },
	mvm_badwater_final: { height: 2048, width: 1779 },
	mvm_bigrock: { height: 2048, width: 1020 },
	mvm_coaltown: { height: 2048, width: 1072 },
	mvm_coastrock_rc3: { height: 1746, width: 2048 },
	mvm_decoy: { height: 2048, width: 1221 },
	mvm_downtown_final4b: { height: 1559, width: 2048 },
	mvm_ghost_town: { height: 2048, width: 1072 },
	mvm_giza_b7: { height: 1740, width: 2048 },
	mvm_intersection: { height: 2048, width: 1655 },
	mvm_isolation_rc3: { height: 2048, width: 1925 },
	mvm_mannhattan: { height: 2048, width: 1797 },
	mvm_mannworks: { height: 2048, width: 1125 },
	mvm_meltdown_rc7: { height: 2048, width: 1437 },
	mvm_metro_rc4: { height: 2048, width: 1264 },
	mvm_newnormandy: { height: 2048, width: 938 },
	mvm_rottenburg: { height: 2048, width: 1612 },
	mvm_sequoia_rc8: { height: 1427, width: 2048 },
	mvm_spacepost_rc1b: { height: 1433, width: 2048 },
	mvm_underground_rc4: { height: 2048, width: 1017 },
	mvm_underworld_rc3: { height: 2048, width: 1005 },
	mvm_waterfront_rc4: { height: 1755, width: 2048 },
	mvm_yucatan_rc4: { height: 2048, width: 685 },
	pl_upward: { height: 1875, width: 2048 },
};
