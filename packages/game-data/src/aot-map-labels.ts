// The names the site shows for normal TF2 maps in the AOT map pool
// (aot-map-pool.ts), worked out from the map's file name: "koth_harvest_final"
// is Harvest, "pl_wutville_event" is Wutville Event. A name TF2 spells its
// own way is in MAP_NAMES. Two maps that end up with one name (Badlands is an
// Arena, a KOTH and a Control Points map) get their game type after it.

/** TF2's game types, by the prefix of the map's file name. */
export const AOT_GAME_TYPES: Readonly<Record<string, string>> = {
	"2koth": "King of the Hill",
	arena: "Arena",
	cp: "Control Points",
	cppl: "Control Points",
	ctf: "Capture the Flag",
	htf: "Hold the Flag",
	koth: "King of the Hill",
	pass: "PASS Time",
	pd: "Player Destruction",
	pl: "Payload",
	plr: "Payload Race",
	rd: "Robot Destruction",
	sd: "Special Delivery",
	tc: "Territorial Control",
	tow: "Tug of War",
	vsh: "Versus Saxton Hale",
	zi: "Zombie Infection",
};

/** The short tag after a name two maps share. */
const GAME_TYPE_TAGS: Readonly<Record<string, string>> = {
	"2koth": "KOTH",
	arena: "Arena",
	cp: "CP",
	cppl: "CP",
	ctf: "CTF",
	koth: "KOTH",
	pd: "PD",
	pl: "Payload",
	plr: "Payload Race",
	vsh: "VSH",
};

/** Names TF2 spells its own way. */
const MAP_NAMES: Readonly<Record<string, string>> = {
	"2koth_abbey": "Abbey",
	cp_5gorge: "5Gorge",
	cp_canaveral_5cp: "Canaveral",
	cp_degrootkeep: "DeGroot Keep",
	cp_degrootkeep_rats: "DeGroot Keep Rats",
	cp_manor_event: "Mann Manor",
	cp_mercenarypark: "Mercenary Park",
	cp_mountainlab: "Mountain Lab",
	cp_spookeyridge: "Spookey Ridge",
	cp_standin_final: "Standin",
	cp_sunshine_event: "Sinshine",
	ctf_2fort: "2Fort",
	ctf_2fort_invasion: "2Fort Invasion",
	ctf_doublecross: "Double Cross",
	ctf_doublecross_event: "Double Cross Event",
	ctf_doublecross_snowy: "Double Cross Snowy",
	ctf_helltrain_event: "Helltrain",
	koth_camp_saxton: "Camp Saxton",
	koth_databank_snowy: "Databank Snowy",
	koth_king: "Kong King",
	koth_lakeside_event: "Ghost Fort",
	koth_los_muertos: "Los Muertos",
	koth_maple_ridge_event: "Maple Ridge Event",
	koth_viaduct_event: "Eyeaduct",
	pd_atom_smash: "Atom Smash",
	pd_cursed_cove_event: "Cursed Cove",
	pd_monster_bash: "Monster Bash",
	pd_pit_of_death_event: "Pit of Death",
	pl_cactuscanyon: "Cactus Canyon",
	pl_fifthcurve_event: "Brimstone",
	pl_millstone_event: "Hellstone",
	pl_precipice_event_final: "Precipice",
	pl_rumble_event: "Gravestone",
	pl_rumford_event: "Rumford",
	pl_snowycoast: "Snowycoast",
	pl_terror_event: "Terror",
	plr_bananabay: "Banana Bay",
	plr_hightower_event: "Helltower",
	sd_doomsday_event: "Carnival of Carnage",
};

/** Version and release marks at the end of a file name. */
const VERSION_PART = /^(final\d*|rc\d+|[abv]\d+)$/;

/** The game type of a map, from its file name's prefix. */
export function aotGameType(mapId: string): string {
	return AOT_GAME_TYPES[mapId.split("_")[0] ?? ""] ?? "Normal map";
}

function baseName(mapId: string): string {
	const named = MAP_NAMES[mapId];
	if (named) {
		return named;
	}
	const words = mapId
		.split("_")
		.slice(1)
		.filter((word) => !VERSION_PART.test(word));
	return words
		.map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
		.join(" ");
}

/**
 * The site's name for each map: its own name, with the game type after it
 * when another map in the list has the same one. A map in `keep` (the AOT
 * maps the site named before the pool) keeps its plain name.
 */
export function aotMapLabels(
	mapIds: readonly string[],
	keep: ReadonlySet<string>
): ReadonlyMap<string, string> {
	const counts = new Map<string, number>();
	for (const mapId of mapIds) {
		const name = baseName(mapId);
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	return new Map(
		mapIds.map((mapId): [string, string] => {
			const name = baseName(mapId);
			if ((counts.get(name) ?? 0) < 2 || keep.has(mapId)) {
				return [mapId, name];
			}
			const prefix = mapId.split("_")[0] ?? "";
			return [mapId, `${name} (${GAME_TYPE_TAGS[prefix] ?? prefix})`];
		})
	);
}
