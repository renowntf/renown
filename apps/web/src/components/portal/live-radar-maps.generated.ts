// Made by apps/web/scripts/map-radar.ts: do not edit by hand.
//
// Where each radar picture (public/assets/maps/radar/<map>.png) sits on its
// map: one pixel is `cell` Hammer units, the left edge is x = `x0`, the
// top edge is y = `y0` (y grows up the picture).

export interface RadarMap {
	cell: number;
	height: number;
	width: number;
	x0: number;
	y0: number;
}

export const RADAR_MAPS: Readonly<Record<string, RadarMap>> = {
	cp_badlands: { cell: 9, height: 1093, width: 588, x0: -2646, y0: 4959 },
	cp_foundry: { cell: 11, height: 1009, width: 269, x0: -1474, y0: 5544 },
	ctf_2fort: { cell: 8, height: 984, width: 416, x0: -1576, y0: 3936 },
	koth_viaduct: { cell: 7, height: 1058, width: 394, x0: -2856, y0: 3703 },
	mvm_area_52_rc4: { cell: 8, height: 1012, width: 758, x0: -4352, y0: 4352 },
	mvm_badwater_final: { cell: 6, height: 1079, width: 1070, x0: -2538, y0: 3042 },
	mvm_bigrock: { cell: 9, height: 984, width: 490, x0: -2511, y0: 5616 },
	mvm_coaltown: { cell: 7, height: 969, width: 507, x0: -1722, y0: 3178 },
	mvm_coastrock_rc3: { cell: 6, height: 710, width: 958, x0: -1638, y0: 2934 },
	mvm_decoy: { cell: 6, height: 867, width: 517, x0: -1662, y0: 2592 },
	mvm_downtown_final4b: { cell: 9, height: 647, width: 980, x0: -4554, y0: 2907 },
	mvm_ghost_town: { cell: 7, height: 969, width: 507, x0: -1722, y0: 3178 },
	mvm_giza_b7: { cell: 8, height: 1067, width: 897, x0: -4384, y0: 2896 },
	mvm_intersection: { cell: 8, height: 848, width: 970, x0: -4424, y0: 4600 },
	mvm_isolation_rc3: { cell: 7, height: 1085, width: 997, x0: -2716, y0: 3206 },
	mvm_mannhattan: { cell: 7, height: 945, width: 829, x0: -3227, y0: 2597 },
	mvm_mannworks: { cell: 6, height: 1076, width: 591, x0: -1512, y0: 3450 },
	mvm_meltdown_rc7: { cell: 8, height: 1079, width: 631, x0: -4016, y0: 8016 },
	mvm_metro_rc4: { cell: 7, height: 1089, width: 710, x0: -3430, y0: 3479 },
	mvm_newnormandy: { cell: 8, height: 1038, width: 421, x0: -1928, y0: 4416 },
	mvm_rottenburg: { cell: 7, height: 1019, width: 802, x0: -2373, y0: 3556 },
	mvm_sequoia_rc8: { cell: 9, height: 626, width: 1031, x0: -8676, y0: 1449 },
	mvm_spacepost_rc1b: { cell: 7, height: 688, width: 1076, x0: -1890, y0: 2660 },
	mvm_underground_rc4: { cell: 8, height: 1096, width: 522, x0: -1360, y0: 5152 },
	mvm_underworld_rc3: { cell: 9, height: 978, width: 480, x0: -1431, y0: 5157 },
	mvm_waterfront_rc4: { cell: 6, height: 760, width: 887, x0: -2916, y0: 1548 },
	mvm_yucatan_rc4: { cell: 12, height: 1055, width: 353, x0: -2460, y0: 7656 },
	pl_upward: { cell: 6, height: 880, width: 961, x0: -2832, y0: 2058 },
};
