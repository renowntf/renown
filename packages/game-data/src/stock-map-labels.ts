// The names of TF2's own MvM maps, written as TF2 writes them (the
// TF_MVM_Map_* strings of resource/tf_english.txt). The map list (maps.ts),
// the mission and map contracts and every other text that names a stock MvM
// map read the name here, so it is spelled one way everywhere.

export const STOCK_MVM_MAP_LABELS = {
	mvm_bigrock: "BigRock",
	mvm_coaltown: "Coal Town",
	mvm_decoy: "Decoy",
	mvm_ghost_town: "Ghost Town",
	mvm_mannhattan: "Mannhattan",
	mvm_mannworks: "Mannworks",
	mvm_rottenburg: "Rottenburg",
} as const;

export type StockMvmMapId = keyof typeof STOCK_MVM_MAP_LABELS;

/** The name of a stock MvM map. Throws for any other map id. */
export function stockMvmMapLabel(mapId: string): string {
	const label = (STOCK_MVM_MAP_LABELS as Readonly<Record<string, string>>)[
		mapId
	];
	if (!label) {
		throw new Error(`Not a stock MvM map: ${mapId}`);
	}
	return label;
}
