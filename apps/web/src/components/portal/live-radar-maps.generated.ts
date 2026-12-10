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
	cp_badlands: { cell: 9, height: 1070, width: 572, x0: -2574, y0: 4815 },
	cp_foundry: { cell: 11, height: 1002, width: 262, x0: -1441, y0: 5511 },
	ctf_2fort: { cell: 8, height: 970, width: 645, x0: -2520, y0: 3880 },
	koth_viaduct: { cell: 7, height: 1040, width: 372, x0: -2793, y0: 3640 },
	mvm_area_52_rc4: { cell: 8, height: 1067, width: 1039, x0: -4400, y0: 5256 },
	mvm_badwater_final: {
		cell: 6,
		height: 1055,
		width: 915,
		x0: -2466,
		y0: 2970,
	},
	mvm_bigrock: { cell: 8, height: 1091, width: 535, x0: -2448, y0: 5552 },
	mvm_coaltown: { cell: 6, height: 963, width: 559, x0: -1608, y0: 3042 },
	mvm_coastrock_rc3: { cell: 6, height: 648, width: 763, x0: -1350, y0: 2634 },
	mvm_decoy: { cell: 6, height: 776, width: 488, x0: -1566, y0: 2424 },
	mvm_downtown_final4b: {
		cell: 7,
		height: 767,
		width: 1013,
		x0: -3871,
		y0: 2513,
	},
	mvm_ghost_town: { cell: 6, height: 963, width: 559, x0: -1608, y0: 3042 },
	mvm_giza_b7: { cell: 7, height: 944, width: 879, x0: -4326, y0: 1029 },
	mvm_intersection: { cell: 6, height: 1030, width: 1027, x0: -2892, y0: 4530 },
	mvm_isolation_rc3: {
		cell: 6,
		height: 1082,
		width: 1014,
		x0: -1950,
		y0: 3144,
	},
	mvm_mannhattan: { cell: 7, height: 1065, width: 1025, x0: -1750, y0: 3500 },
	mvm_mannworks: { cell: 6, height: 818, width: 566, x0: -1446, y0: 2442 },
	mvm_meltdown_rc7: { cell: 7, height: 1012, width: 703, x0: -3948, y0: 7063 },
	mvm_metro_rc4: { cell: 7, height: 1080, width: 649, x0: -3066, y0: 3479 },
	mvm_newnormandy: { cell: 7, height: 1090, width: 450, x0: -1771, y0: 4004 },
	mvm_rottenburg: { cell: 6, height: 1046, width: 857, x0: -2292, y0: 3426 },
	mvm_sequoia_rc8: { cell: 7, height: 763, width: 1046, x0: -6790, y0: 1211 },
	mvm_spacepost_rc1b: { cell: 7, height: 672, width: 968, x0: -1197, y0: 2100 },
	mvm_underground_rc4: {
		cell: 7,
		height: 1058,
		width: 518,
		x0: -1302,
		y0: 4438,
	},
	mvm_underworld_rc3: {
		cell: 7,
		height: 1038,
		width: 518,
		x0: -1302,
		y0: 4438,
	},
	mvm_waterfront_rc4: { cell: 6, height: 903, width: 861, x0: -2826, y0: 3108 },
	mvm_yucatan_rc4: { cell: 12, height: 1049, width: 347, x0: -2424, y0: 7620 },
	pl_upward: { cell: 8, height: 948, width: 914, x0: -3168, y0: 3392 },
};
