// The AOT map pool: every normal TF2 map the game servers have, and whether
// Attack on Teufort can run it for Renown. A map that passed its test run (an
// Expedition wave with bots on the test server, tools/ci-tf2-tests.ts
// --suite selftest, entry "<map>@expedition#1") is in the pool: Expeditions,
// the Gauntlet and the AOT servers pick from it, and the site shows it on the
// map wall. Every other map is listed with the reason it is out, so none is
// left out without a word (issue #164).
//
// A map changes status by its line below. The stock MvM maps are not here:
// they are always in the pool.

import { aotMapLabels } from "./aot-map-labels";

/** Where a map stands: in the pool, or why it is out. */
export type AotMapStatus =
	| "pass"
	| "untested"
	| "no-nav"
	| "no-shop"
	| "no-credits"
	| "no-robots"
	| "robots-stuck"
	| "robots-off-nav"
	| "not-mvm"
	| "wave-stuck"
	| "crash";

/** Why a map is out, the way the site says it. */
export const AOT_MAP_STATUS_REASONS: Readonly<
	Record<Exclude<AotMapStatus, "pass">, string>
> = {
	crash: "The test server crashed while it ran the map.",
	"no-credits":
		"Destroyed robots paid no credits in the test run, so nobody could buy upgrades.",
	"no-nav":
		"No nav mesh on our servers yet, so robots cannot find their way around.",
	"no-robots": "No robots came out in the test run.",
	"no-shop":
		"AOT placed no upgrade station on the map, so nobody could buy upgrades.",
	"not-mvm":
		"AOT could not turn the map into Mann vs. Machine: the mission did not load.",
	"robots-off-nav":
		"Some robots are put where they cannot walk out, in its full test run.",
	"robots-stuck": "Robots stayed in their spawn in a test run.",
	untested: "Waiting for its test run.",
	"wave-stuck": "A test wave never ended.",
};

/** The missions a pool map runs (aot-routes.ts): Machine Massacre, or Big
 * Apple Barricade on the few maps that passed only with it. */
export type AotPoolMission = "adv_machine_massacre" | "int_big_apple_barricade";

/** The mission of a pool map that names none. The servers set it as AOT's
 * aot_default_mission (tools/aot-files.ts). */
export const AOT_DEFAULT_POOL_MISSION: AotPoolMission = "adv_machine_massacre";

/** Every normal map on the servers, by file name, with its status, and the
 * mission it passed with when that is not Machine Massacre. */
const MAP_STATUS: readonly (readonly [
	mapId: string,
	status: AotMapStatus,
	mission?: AotPoolMission,
])[] = [
	["2koth_abbey", "no-nav"],
	["arena_afterlife", "no-nav"],
	["arena_badlands", "no-shop"],
	["arena_byre", "no-shop"],
	["arena_granary", "no-shop"],
	["arena_lumberyard", "no-shop"],
	["arena_lumberyard_event", "no-nav"],
	["arena_nucleus", "no-shop"],
	["arena_offblast_final", "no-shop"],
	["arena_perks", "no-nav"],
	["arena_ravine", "no-shop"],
	["arena_sawmill", "no-shop"],
	["arena_watchtower", "no-shop"],
	["arena_well", "no-shop"],
	["cp_5gorge", "pass"],
	["cp_altitude", "no-nav"],
	["cp_ambush_event", "no-nav"],
	["cp_badlands", "pass"],
	["cp_brew", "no-nav"],
	["cp_burghausen", "no-nav"],
	["cp_canaveral_5cp", "no-nav"],
	["cp_cargo", "no-nav"],
	["cp_carrier", "no-nav"],
	["cp_cloak", "no-shop"],
	["cp_coldfront", "pass"],
	["cp_conifer", "no-nav"],
	["cp_cowerhouse", "no-nav"],
	["cp_darkmarsh", "no-nav"],
	["cp_degrootkeep", "pass"],
	["cp_degrootkeep_rats", "no-nav"],
	["cp_dustbowl", "pass"],
	["cp_egypt_final", "robots-stuck"],
	["cp_fastlane", "pass"],
	["cp_fortezza", "no-nav"],
	["cp_foundry", "robots-off-nav"],
	["cp_freaky_fair", "no-nav"],
	["cp_freight_final1", "pass"],
	["cp_frostwatch", "no-nav"],
	["cp_fulgur", "no-nav"],
	["cp_gorge", "pass"],
	["cp_gorge_event", "pass"],
	["cp_granary", "pass"],
	["cp_gravelpit", "pass"],
	["cp_gravelpit_snowy", "no-nav"],
	["cp_gullywash_final1", "pass"],
	["cp_hadal", "no-nav"],
	["cp_hardwood_final", "no-nav"],
	["cp_holyhell", "no-nav"],
	["cp_junction_final", "pass"],
	["cp_lavapit_final", "no-nav"],
	["cp_manor_event", "pass"],
	["cp_mercenarypark", "robots-stuck"],
	["cp_metalworks", "pass"],
	["cp_mojave", "no-nav"],
	["cp_mossrock", "pass"],
	["cp_mountainlab", "pass"],
	["cp_outpost", "pass"],
	["cp_overgrown", "no-nav"],
	["cp_powerhouse", "pass"],
	["cp_premuda", "no-nav"],
	["cp_process_final", "pass"],
	["cp_reckoner", "no-nav"],
	["cp_snakewater_final1", "pass"],
	["cp_snowplow", "pass"],
	["cp_spookeyridge", "no-nav"],
	["cp_standin_final", "pass"],
	["cp_steel", "robots-stuck"],
	["cp_sulfur", "pass"],
	["cp_sunshine", "pass"],
	["cp_sunshine_event", "pass"],
	["cp_vanguard", "pass"],
	["cp_well", "pass"],
	["cp_wildcat_event", "pass"],
	["cp_yukon_final", "pass"],
	["cppl_gavle", "robots-stuck"],
	["ctf_2fort", "pass"],
	["ctf_2fort_invasion", "pass"],
	["ctf_applejack", "no-nav"],
	["ctf_crasher", "pass"],
	["ctf_doublecross", "pass"],
	["ctf_doublecross_event", "pass"],
	["ctf_doublecross_snowy", "pass"],
	["ctf_foundry", "pass"],
	["ctf_frosty", "pass"],
	["ctf_gorge", "pass"],
	["ctf_haarp", "no-nav"],
	["ctf_hellfire", "pass"],
	["ctf_helltrain_event", "pass"],
	["ctf_landfall", "pass"],
	["ctf_medi_evil", "pass"],
	["ctf_pelican_peak", "pass", "int_big_apple_barricade"],
	["ctf_penguin_peak", "pass", "int_big_apple_barricade"],
	["ctf_pressure", "pass"],
	["ctf_sawmill", "pass"],
	["ctf_sidewinder", "pass"],
	["ctf_snowfall_final", "no-nav"],
	["ctf_thundermountain", "pass"],
	["ctf_turbine", "pass"],
	["ctf_turbine_winter", "no-nav"],
	["ctf_well", "pass"],
	["htf_marshlands", "pass", "int_big_apple_barricade"],
	["koth_badlands", "pass"],
	["koth_bagel_event", "pass"],
	["koth_blowout", "no-nav"],
	["koth_boardwalk", "pass"],
	["koth_brazil", "pass"],
	["koth_cachoeira", "pass"],
	["koth_camp_saxton", "pass"],
	["koth_cascade", "pass"],
	["koth_databank_snowy", "pass"],
	["koth_demolition", "pass"],
	["koth_dryfield", "pass"],
	["koth_dusker", "pass"],
	["koth_fjord", "pass"],
	["koth_harvest_event", "pass"],
	["koth_harvest_final", "pass"],
	["koth_highpass", "pass"],
	["koth_king", "wave-stuck"],
	["koth_krampus", "not-mvm"],
	["koth_lakeside_event", "wave-stuck"],
	["koth_lakeside_final", "pass"],
	["koth_lazarus", "pass"],
	["koth_los_muertos", "pass"],
	["koth_mannhole", "robots-stuck"],
	["koth_maple_ridge_event", "pass"],
	["koth_megalo", "no-nav"],
	["koth_megaton", "pass"],
	["koth_moonshine_event", "pass"],
	["koth_nucleus", "pass"],
	["koth_overcast_final", "pass"],
	["koth_probed", "pass"],
	["koth_rotunda", "pass"],
	["koth_sawmill", "pass"],
	["koth_sawmill_event", "pass"],
	["koth_sharkbay", "pass"],
	["koth_shorelight", "no-nav"],
	["koth_slasher", "pass"],
	["koth_slaughter_event", "pass"],
	["koth_slime", "pass"],
	["koth_snowtower", "pass"],
	["koth_suijin", "pass"],
	["koth_synthetic_event", "pass"],
	["koth_toxic", "pass"],
	["koth_trainsawlaser", "pass"],
	["koth_undergrove_event", "pass"],
	["koth_viaduct", "pass"],
	["koth_viaduct_event", "pass"],
	["koth_winter_ridge", "pass"],
	["pass_brickyard", "pass"],
	["pass_district", "pass", "int_big_apple_barricade"],
	["pass_timbertown", "pass"],
	["pd_atom_smash", "no-nav"],
	["pd_circus", "not-mvm"],
	["pd_cursed_cove_event", "pass"],
	["pd_farmageddon", "pass"],
	["pd_galleria", "no-nav"],
	["pd_mannsylvania", "pass"],
	["pd_monster_bash", "pass"],
	["pd_nutcracker", "no-nav"],
	["pd_pit_of_death_event", "pass"],
	["pd_selbyen", "no-nav"],
	["pd_snowville_event", "pass"],
	["pd_watergate", "pass"],
	["pl_aquarius", "pass"],
	["pl_aridpass_event", "pass"],
	["pl_badwater", "robots-stuck"],
	["pl_barnblitz", "robots-stuck"],
	["pl_bloodwater", "pass"],
	["pl_borneo", "pass"],
	["pl_breadspace", "pass"],
	["pl_cactuscanyon", "pass"],
	["pl_camber", "pass"],
	["pl_cashworks", "robots-stuck"],
	["pl_chilly", "robots-stuck"],
	["pl_citadel", "pass"],
	["pl_coal_event", "pass"],
	["pl_corruption", "pass"],
	["pl_embargo", "pass"],
	["pl_emerge", "pass"],
	["pl_enclosure_final", "robots-stuck"],
	["pl_fifthcurve_event", "pass"],
	["pl_frontier_final", "pass"],
	["pl_frostcliff", "robots-stuck"],
	["pl_goldrush", "wave-stuck"],
	["pl_hasslecastle", "wave-stuck"],
	["pl_hoodoo_final", "pass"],
	["pl_millstone_event", "pass"],
	["pl_odyssey", "pass"],
	["pl_patagonia", "robots-stuck"],
	["pl_permafrost", "pass"],
	["pl_phoenix", "robots-stuck"],
	["pl_pier", "pass"],
	["pl_precipice_event_final", "wave-stuck"],
	["pl_redwood", "pass"],
	["pl_rumble_event", "pass"],
	["pl_rumford_event", "robots-stuck"],
	["pl_sawtooth", "robots-stuck"],
	["pl_sludgepit_event", "pass"],
	["pl_snowycoast", "robots-stuck"],
	["pl_spineyard", "wave-stuck"],
	["pl_swiftwater_final1", "pass"],
	["pl_terror_event", "pass"],
	["pl_thundermountain", "pass"],
	["pl_upward", "wave-stuck"],
	["pl_venice", "pass"],
	["pl_wutville_event", "pass"],
	["plr_bananabay", "pass"],
	["plr_cutter", "no-nav"],
	["plr_hacksaw", "no-nav"],
	["plr_hacksaw_event", "pass"],
	["plr_hightower", "pass"],
	["plr_hightower_event", "robots-off-nav"],
	["plr_matterhorn", "pass"],
	["plr_nightfall_final", "wave-stuck"],
	["plr_pipeline", "robots-stuck"],
	["rd_asteroid", "no-credits"],
	["sd_doomsday", "no-credits"],
	["sd_doomsday_event", "pass"],
	["tc_hydro", "robots-stuck"],
	["tow_dynamite", "pass", "int_big_apple_barricade"],
	["vsh_distillery", "no-nav"],
	["vsh_maul", "no-nav"],
	["vsh_nucleus", "no-nav"],
	["vsh_outburst", "no-nav"],
	["vsh_skirmish", "no-nav"],
	["vsh_tinyrock", "no-nav"],
	["zi_atoll", "no-nav"],
	["zi_blazehattan", "no-nav"],
	["zi_devastation_final1", "no-nav"],
	["zi_murky", "no-nav"],
	["zi_sanitarium", "no-nav"],
	["zi_woods", "no-nav"],
];

/** The Smissmas maps that joined with a daily Expedition contract of their
 * own (issue #2) and keep it. Every other pool map without a route of its own
 * shares one contract per mission (contracts.ts). */
export const OWN_EXPEDITION_CONTRACT: ReadonlySet<string> = new Set([
	"cp_outpost",
	"koth_databank_snowy",
	"koth_fjord",
	"pl_permafrost",
]);

/** The maps the site named before the pool: they keep their plain name. */
const NAMED_BEFORE = new Set([
	"cp_badlands",
	"cp_foundry",
	"ctf_2fort",
	"koth_viaduct",
	"pl_upward",
]);

const LABELS = aotMapLabels(
	MAP_STATUS.map(([mapId]) => mapId),
	NAMED_BEFORE
);

export interface AotPoolMap {
	label: string;
	mapId: string;
	/** The mission the map runs in the pool. */
	mission: AotPoolMission;
	/** Why the map is out of the pool, or null when it is in. */
	reason: string | null;
	status: AotMapStatus;
}

/** Every normal map with its status, in file-name order. */
export const AOT_MAP_POOL: readonly AotPoolMap[] = MAP_STATUS.map(
	([mapId, status, mission]) => ({
		label: LABELS.get(mapId) ?? mapId,
		mapId,
		mission: mission ?? AOT_DEFAULT_POOL_MISSION,
		reason: status === "pass" ? null : AOT_MAP_STATUS_REASONS[status],
		status,
	})
);

/** The normal maps in the pool. */
export const AOT_POOL_MAPS: readonly AotPoolMap[] = AOT_MAP_POOL.filter(
	(map) => map.status === "pass"
);

/** The normal maps out of the pool, each with its reason. */
export const AOT_BLOCKED_MAPS: readonly AotPoolMap[] = AOT_MAP_POOL.filter(
	(map) => map.status !== "pass"
);

/** True when a normal map passed its test run and is in the pool. */
export function isAotPoolMap(mapId: string): boolean {
	return AOT_POOL_MAPS.some((map) => map.mapId === mapId);
}
