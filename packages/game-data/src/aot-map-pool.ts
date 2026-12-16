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
	"no-nav":
		"No nav mesh on our servers yet, so robots cannot find their way around.",
	"no-robots": "No robots came out in the test run.",
	"not-mvm":
		"AOT could not turn the map into Mann vs. Machine: the mission did not load.",
	"robots-off-nav":
		"Some robots are put where they cannot walk out, in its full test run.",
	"robots-stuck": "The robots stayed in their spawn in the test run.",
	untested: "Waiting for its test run.",
	"wave-stuck": "A test wave never ended.",
};

/** Every normal map on the servers, by file name, with its status. */
const MAP_STATUS: readonly (readonly [mapId: string, status: AotMapStatus])[] =
	[
		["2koth_abbey", "no-nav"],
		["arena_afterlife", "no-nav"],
		["arena_badlands", "untested"],
		["arena_byre", "untested"],
		["arena_granary", "untested"],
		["arena_lumberyard", "untested"],
		["arena_lumberyard_event", "no-nav"],
		["arena_nucleus", "untested"],
		["arena_offblast_final", "untested"],
		["arena_perks", "no-nav"],
		["arena_ravine", "untested"],
		["arena_sawmill", "untested"],
		["arena_watchtower", "untested"],
		["arena_well", "untested"],
		["cp_5gorge", "untested"],
		["cp_altitude", "no-nav"],
		["cp_ambush_event", "no-nav"],
		["cp_badlands", "pass"],
		["cp_brew", "no-nav"],
		["cp_burghausen", "no-nav"],
		["cp_canaveral_5cp", "no-nav"],
		["cp_cargo", "no-nav"],
		["cp_carrier", "no-nav"],
		["cp_cloak", "untested"],
		["cp_coldfront", "untested"],
		["cp_conifer", "no-nav"],
		["cp_cowerhouse", "no-nav"],
		["cp_darkmarsh", "no-nav"],
		["cp_degrootkeep", "untested"],
		["cp_degrootkeep_rats", "no-nav"],
		["cp_dustbowl", "untested"],
		["cp_egypt_final", "untested"],
		["cp_fastlane", "untested"],
		["cp_fortezza", "no-nav"],
		["cp_foundry", "robots-off-nav"],
		["cp_freaky_fair", "no-nav"],
		["cp_freight_final1", "untested"],
		["cp_frostwatch", "no-nav"],
		["cp_fulgur", "no-nav"],
		["cp_gorge", "untested"],
		["cp_gorge_event", "untested"],
		["cp_granary", "untested"],
		["cp_gravelpit", "untested"],
		["cp_gravelpit_snowy", "no-nav"],
		["cp_gullywash_final1", "untested"],
		["cp_hadal", "no-nav"],
		["cp_hardwood_final", "no-nav"],
		["cp_holyhell", "no-nav"],
		["cp_junction_final", "untested"],
		["cp_lavapit_final", "no-nav"],
		["cp_manor_event", "untested"],
		["cp_mercenarypark", "untested"],
		["cp_metalworks", "untested"],
		["cp_mojave", "no-nav"],
		["cp_mossrock", "untested"],
		["cp_mountainlab", "untested"],
		["cp_outpost", "no-nav"],
		["cp_overgrown", "no-nav"],
		["cp_powerhouse", "untested"],
		["cp_premuda", "no-nav"],
		["cp_process_final", "untested"],
		["cp_reckoner", "no-nav"],
		["cp_snakewater_final1", "untested"],
		["cp_snowplow", "untested"],
		["cp_spookeyridge", "no-nav"],
		["cp_standin_final", "untested"],
		["cp_steel", "untested"],
		["cp_sulfur", "untested"],
		["cp_sunshine", "untested"],
		["cp_sunshine_event", "untested"],
		["cp_vanguard", "untested"],
		["cp_well", "untested"],
		["cp_wildcat_event", "untested"],
		["cp_yukon_final", "untested"],
		["cppl_gavle", "untested"],
		["ctf_2fort", "untested"],
		["ctf_2fort_invasion", "untested"],
		["ctf_applejack", "no-nav"],
		["ctf_crasher", "untested"],
		["ctf_doublecross", "untested"],
		["ctf_doublecross_event", "untested"],
		["ctf_doublecross_snowy", "untested"],
		["ctf_foundry", "untested"],
		["ctf_frosty", "untested"],
		["ctf_gorge", "untested"],
		["ctf_haarp", "no-nav"],
		["ctf_hellfire", "untested"],
		["ctf_helltrain_event", "untested"],
		["ctf_landfall", "untested"],
		["ctf_medi_evil", "untested"],
		["ctf_pelican_peak", "untested"],
		["ctf_penguin_peak", "untested"],
		["ctf_pressure", "untested"],
		["ctf_sawmill", "untested"],
		["ctf_sidewinder", "untested"],
		["ctf_snowfall_final", "no-nav"],
		["ctf_thundermountain", "untested"],
		["ctf_turbine", "untested"],
		["ctf_turbine_winter", "no-nav"],
		["ctf_well", "untested"],
		["htf_marshlands", "untested"],
		["koth_badlands", "untested"],
		["koth_bagel_event", "untested"],
		["koth_blowout", "no-nav"],
		["koth_boardwalk", "untested"],
		["koth_brazil", "untested"],
		["koth_cachoeira", "untested"],
		["koth_camp_saxton", "untested"],
		["koth_cascade", "untested"],
		["koth_databank_snowy", "untested"],
		["koth_demolition", "untested"],
		["koth_dryfield", "untested"],
		["koth_dusker", "untested"],
		["koth_fjord", "untested"],
		["koth_harvest_event", "untested"],
		["koth_harvest_final", "untested"],
		["koth_highpass", "untested"],
		["koth_king", "untested"],
		["koth_krampus", "untested"],
		["koth_lakeside_event", "untested"],
		["koth_lakeside_final", "untested"],
		["koth_lazarus", "untested"],
		["koth_los_muertos", "untested"],
		["koth_mannhole", "untested"],
		["koth_maple_ridge_event", "untested"],
		["koth_megalo", "no-nav"],
		["koth_megaton", "untested"],
		["koth_moonshine_event", "untested"],
		["koth_nucleus", "untested"],
		["koth_overcast_final", "untested"],
		["koth_probed", "untested"],
		["koth_rotunda", "untested"],
		["koth_sawmill", "untested"],
		["koth_sawmill_event", "untested"],
		["koth_sharkbay", "untested"],
		["koth_shorelight", "no-nav"],
		["koth_slasher", "untested"],
		["koth_slaughter_event", "untested"],
		["koth_slime", "untested"],
		["koth_snowtower", "untested"],
		["koth_suijin", "untested"],
		["koth_synthetic_event", "untested"],
		["koth_toxic", "untested"],
		["koth_trainsawlaser", "untested"],
		["koth_undergrove_event", "untested"],
		["koth_viaduct", "untested"],
		["koth_viaduct_event", "untested"],
		["koth_winter_ridge", "untested"],
		["pass_brickyard", "untested"],
		["pass_district", "untested"],
		["pass_timbertown", "untested"],
		["pd_atom_smash", "no-nav"],
		["pd_circus", "untested"],
		["pd_cursed_cove_event", "untested"],
		["pd_farmageddon", "untested"],
		["pd_galleria", "no-nav"],
		["pd_mannsylvania", "untested"],
		["pd_monster_bash", "untested"],
		["pd_nutcracker", "no-nav"],
		["pd_pit_of_death_event", "untested"],
		["pd_selbyen", "no-nav"],
		["pd_snowville_event", "untested"],
		["pd_watergate", "untested"],
		["pl_aquarius", "untested"],
		["pl_aridpass_event", "untested"],
		["pl_badwater", "untested"],
		["pl_barnblitz", "untested"],
		["pl_bloodwater", "untested"],
		["pl_borneo", "untested"],
		["pl_breadspace", "untested"],
		["pl_cactuscanyon", "untested"],
		["pl_camber", "untested"],
		["pl_cashworks", "untested"],
		["pl_chilly", "untested"],
		["pl_citadel", "untested"],
		["pl_coal_event", "untested"],
		["pl_corruption", "untested"],
		["pl_embargo", "untested"],
		["pl_emerge", "untested"],
		["pl_enclosure_final", "untested"],
		["pl_fifthcurve_event", "untested"],
		["pl_frontier_final", "untested"],
		["pl_frostcliff", "untested"],
		["pl_goldrush", "untested"],
		["pl_hasslecastle", "untested"],
		["pl_hoodoo_final", "untested"],
		["pl_millstone_event", "untested"],
		["pl_odyssey", "untested"],
		["pl_patagonia", "untested"],
		["pl_permafrost", "untested"],
		["pl_phoenix", "untested"],
		["pl_pier", "untested"],
		["pl_precipice_event_final", "untested"],
		["pl_redwood", "untested"],
		["pl_rumble_event", "untested"],
		["pl_rumford_event", "untested"],
		["pl_sawtooth", "no-nav"],
		["pl_sludgepit_event", "untested"],
		["pl_snowycoast", "untested"],
		["pl_spineyard", "untested"],
		["pl_swiftwater_final1", "untested"],
		["pl_terror_event", "untested"],
		["pl_thundermountain", "untested"],
		["pl_upward", "wave-stuck"],
		["pl_venice", "untested"],
		["pl_wutville_event", "untested"],
		["plr_bananabay", "untested"],
		["plr_cutter", "no-nav"],
		["plr_hacksaw", "no-nav"],
		["plr_hacksaw_event", "untested"],
		["plr_hightower", "untested"],
		["plr_hightower_event", "untested"],
		["plr_matterhorn", "untested"],
		["plr_nightfall_final", "untested"],
		["plr_pipeline", "untested"],
		["rd_asteroid", "untested"],
		["sd_doomsday", "untested"],
		["sd_doomsday_event", "untested"],
		["tc_hydro", "untested"],
		["tow_dynamite", "untested"],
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
	/** Why the map is out of the pool, or null when it is in. */
	reason: string | null;
	status: AotMapStatus;
}

/** Every normal map with its status, in file-name order. */
export const AOT_MAP_POOL: readonly AotPoolMap[] = MAP_STATUS.map(
	([mapId, status]) => ({
		label: LABELS.get(mapId) ?? mapId,
		mapId,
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
