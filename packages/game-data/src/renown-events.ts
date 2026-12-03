// The TF2 game events a contract can count.

export type RenownEventName =
	| "player_death"
	| "player_hurt"
	| "player_healed"
	| "object_destroyed"
	| "player_builtobject"
	| "mvm_pickup_currency"
	| "mvm_wave_complete"
	| "mvm_mission_complete"
	| "mvm_bomb_reset_by_player"
	| "mvm_tank_destroyed_by_players"
	| "mvm_kill_robot_delivering_bomb"
	| "mvm_sentrybuster_detonate"
	| "mvm_begin_wave"
	| "revive_player_complete"
	| "teamplay_point_captured";

export const SUPPORTED_RENOWN_EVENTS = [
	"player_death",
	"player_hurt",
	"player_healed",
	"object_destroyed",
	"player_builtobject",
	"mvm_pickup_currency",
	"mvm_wave_complete",
	"mvm_mission_complete",
	"mvm_bomb_reset_by_player",
	"mvm_tank_destroyed_by_players",
	"mvm_kill_robot_delivering_bomb",
	"mvm_sentrybuster_detonate",
	"mvm_begin_wave",
	"revive_player_complete",
	"teamplay_point_captured",
] as const satisfies readonly RenownEventName[];
