#if defined _RENOWN_COMMON_INCLUDED
    #endinput
#endif
#define _RENOWN_COMMON_INCLUDED

#define RENOWN_VERSION "0.2.0"
// Keep in step with MAX_SERVER_CONTRACTS in packages/game-data/src/workshop.ts
// and with the contract limit of the sync schema on the API.
#define RENOWN_MAX_CONTRACTS 512
#define RENOWN_MAX_CONTRACT_FILTERS 4
#define RENOWN_MAX_HOOKED_EVENTS 96
#define RENOWN_MAX_PAYLOAD 8192
#define RENOWN_SPAWN_PARTICLE "teleporter_mvm_bot"
#define RENOWN_GEM_MODEL_COUNT 7
#define RENOWN_WEB_URL "https://renown.tf"
#define RENOWN_MVM_PLAYER_SLOTS 6
#define RENOWN_MVM_MAX_CONNECTED 32
#define RENOWN_HEALTH_TICK 0.25
// CCaptureFlag m_nFlagStatus: 0 home, 1 carried, 2 dropped.
#define RENOWN_FLAG_STATUS_DROPPED 2
// Seconds a robot may stand in its spawn room, where nothing can hurt it,
// before it is removed so the wave can end.
#define RENOWN_ROBOT_SPAWN_ROOM_LIMIT 60.0
#define RENOWN_WEEKLY_BOOST_CAP 100000
#define RENOWN_TOTAL_MISSION_WAVES 8
#define RENOWN_MAX_RUN_MISSION 96
#define RENOWN_MAX_LEADERBOARD_NAME 64
#define RENOWN_MAX_OBJECTIVE_BOTS 2
#define RENOWN_WEEKLY_STREAK_GOAL 3
#define RENOWN_MAX_SPELLS 8
#define RENOWN_MAX_SPELL_SHOP_ITEMS 9
#define RENOWN_MAX_SKELETONS 8
#define RENOWN_TOKEN_TIER_COUNT 4
#define RENOWN_MAX_WAVE_RECORDS 128
#define RENOWN_ENEMY_HEALTH_ATTRIBUTE 269
#define RENOWN_MAX_SPAWN_LOCATIONS 2048

enum RenownMode
{
    Mode_Rift,
    Mode_Expedition,
    Mode_Aot,
};

// A robot's charge class (charge.inc). Civilian is a stock robot.
enum RenownTier
{
    Tier_Civilian,
    Tier_Overcharged,
    Tier_Megacharged,
    Tier_Chaos,
    Tier_Count,
};

// Playlist modifiers, in the same order as the API's modifier ids. The live
// set is a bitmask so every hot path can test it without a string compare.
enum RenownModifier
{
    Modifier_GlassCannon,
    Modifier_EliteSurge,
    Modifier_LowGravity,
    Modifier_Bloodlust,
    Modifier_Hardcore,
    Modifier_DoubleXp,
    Modifier_X10,
    Modifier_Haunted,
    Modifier_NoRespawn,
    Modifier_BigSquad,
    Modifier_FieldRespawn,
    Modifier_SpellDrops,
    Modifier_WildMagic, Modifier_CritsOnly, Modifier_InstantRespawn, Modifier_Fog, Modifier_BigAndTiny, Modifier_ClassWars, Modifier_FastHands, Modifier_Randomizer, Modifier_GrapplingHooks, Modifier_Mannpower, Modifier_OddJobs,
    Modifier_Count,
};

// The timed objective an Expedition run plays for (run_objective.inc): none
// for a plain Expedition, the Raid playlist's control points or the Escort
// playlist's Civilian; Gauntlet, the squad's roguelike run (gauntlet.inc); Civilian, the Engineers to keep alive, and Fort, the fort to hold (sidequest.inc). Same
// order as the API's objective values.
enum RenownObjective
{
    RenownObjective_None,
    RenownObjective_Raid,
    RenownObjective_Escort,
    RenownObjective_Gauntlet,
    RenownObjective_Civilian, RenownObjective_Fort,
    RenownObjective_Count,
};

char g_RenownObjectiveIds[RenownObjective_Count][] = { "none", "raid", "escort", "gauntlet", "civilian", "fort" };

// x10: which mercs carry the ten-times clip and ammo attributes.
bool g_RenownX10Applied[MAXPLAYERS + 1];

enum RenownDropKind
{
    Drop_ClassToken,
    Drop_WeaponToken,
    Drop_SpellToken,
    // A Chaos robot's crystal, a gold bar and a bundle: the API pays the bars.
    Drop_BarCrystal, Drop_GoldBar, Drop_BarBundle,
};

enum RenownTokenTier
{
    TokenTier_Freelance,
    TokenTier_Mercenary,
    TokenTier_Commando,
    TokenTier_Elite,
    TokenTier_Count,
};

enum RenownStat
{
    Stat_Kills,
    Stat_Deaths,
    Stat_Assists,
    Stat_Damage,
    Stat_Healing,
    Stat_BuildingsBuilt,
    Stat_BuildingsDestroyed,
    Stat_RobotsKilled,
    Stat_GiantsKilled,
    Stat_TanksDestroyed,
    Stat_SentryBustersDestroyed,
    Stat_CreditsCollected,
    Stat_WavesCleared,
    Stat_Revives,
    Stat_BossDamage,
    Stat_BombResets,
    Stat_Headshots,
    Stat_Backstabs,
    Stat_Captures,
    Stat_DamageTaken,
    Stat_TimePlayedSeconds,
    Stat_BestWave,
    Stat_MissionsCompleted,
    Stat_DucksEarned,
    Stat_Extractions,
    Stat_HaulBanked,
    Stat_BestHaul,
    Stat_HalloweenBosses,
    // Invasion as Be With Robots played it, before #268. Nothing adds to them
    // now; they stay so the stats after them keep their ids.
    Stat_BombsDeployed,
    Stat_DefendersDestroyed,
    // Gauntlet (gauntlet_rewards.inc). Best depth is a high mark, not a sum.
    Stat_GauntletRuns,
    Stat_GauntletBestDepth,
    Stat_PerksPicked,
    Stat_Count,
};

// Charge classes, Civilian (stock), Overcharged, Megacharged, Chaos. A Chaos
// robot has Megacharged stats plus two Chaos traits (chaos.inc).
float g_TierScale[Tier_Count] = { 1.0, 1.3, 1.65, 1.65 };
float g_TierHealth[Tier_Count] = { 1.0, 2.0, 4.5, 4.5 };
// Damage a charged robot deals to mercs, times this (giants capped lower).
float g_TierDamage[Tier_Count] = { 1.0, 1.3, 1.75, 1.75 };
// How much faster it fires (shots per second, times this) and moves.
float g_TierFireRate[Tier_Count] = { 1.0, 1.1, 1.3, 1.3 };
float g_TierMoveSpeed[Tier_Count] = { 1.0, 1.0, 1.15, 1.15 };
// What a charged robot pays: XP to the merc who destroys it (half to the
// assister), and the chance in 100 that it drops a token (drops.inc).
int g_RenownTierXp[Tier_Count] = { 0, 25, 150, 400 };
int g_RenownTierDropChance[Tier_Count] = { 14, 40, 100, 100 };
// The chance in 100 of a second roll for its head, on top of the roll its
// size gets (heads.inc). Mirrors headChance in game-data's robot-charge.ts.
int g_RenownTierHeadChance[Tier_Count] = { 0, 20, 70, 100 };
// Outline glow and tint: stock steel, electric blue, gold, Unusual purple.
int g_TierColors[Tier_Count][3] =
{
    { 176, 195, 217 },
    { 94, 152, 217 },
    { 255, 215, 0 },
    { 134, 80, 172 },
};

char g_StatJsonNames[Stat_Count][] =
{
    "kills",
    "deaths",
    "assists",
    "damage",
    "healing",
    "buildingsBuilt",
    "buildingsDestroyed",
    "robotsKilled",
    "giantsKilled",
    "tanksDestroyed",
    "sentryBustersDestroyed",
    "creditsCollected",
    "wavesCleared",
    "revives",
    "bossDamage",
    "bombResets",
    "headshots",
    "backstabs",
    "captures",
    "damageTaken",
    "timePlayedSeconds",
    "bestWave",
    "missionsCompleted",
    "ducksEarned",
    "extractions",
    "haulBanked",
    "bestHaul",
    "halloweenBosses",
    "bombsDeployed",
    "defendersDestroyed",
    "gauntletRuns",
    "gauntletBestDepth",
    "perksPicked",
};

// Every event here is available to the generic contract dispatcher. Contract config can add more.
char g_CoreContractEvents[][] =
{
    "player_death",
    "player_hurt",
    "player_healed",
    "player_extinguished",
    "player_teleported",
    "player_stealsandvich",
    "player_chargedeployed",
    "player_invulned",
    "building_healed",
    "player_builtobject",
    "player_upgradedobject",
    "object_removed",
    "object_destroyed",
    "object_detonated",
    "item_pickup",
    "ctf_flag_captured",
    "teamplay_point_captured",
    "teamplay_capture_broken",
    "teamplay_capture_blocked",
    "teamplay_flag_event",
    "controlpoint_initialized",
    "mvm_pickup_currency",
    "mvm_sniper_headshot_currency",
    "mvm_tank_destroyed_by_players",
    "mvm_kill_robot_delivering_bomb",
    "mvm_bomb_carrier_killed",
    "mvm_sentrybuster_killed",
    "mvm_sentrybuster_detonate",
    "mvm_bomb_reset_by_player",
    "mvm_bomb_deploy_reset_by_player",
    "mvm_begin_wave",
    "mvm_wave_complete", // not _adv_..._no_gates: it follows this one, a 2nd clear (#164)
    "mvm_mission_complete",
    "mvm_wave_failed",
    "mvm_creditbonus_wave",
    "mvm_creditbonus_all",
    "mvm_creditbonus_all_advanced",
    "revive_player_notify",
    "revive_player_stopped",
    "revive_player_complete",
    "player_spawn",
    "renown_team_objective",
};

Database g_Database;
ArrayList g_Drops;
ArrayList g_DisabledObjectiveFlags;
ArrayList g_ReviveMarkers;
ArrayList g_Skeletons;
ArrayList g_RenownSpawnLocations;

ConVar g_CvarMode;
ConVar g_CvarApiUrl;
ConVar g_CvarPublicMotdUrl;
ConVar g_CvarSyncUrl;
ConVar g_CvarSyncToken;
ConVar g_CvarServerId;
ConVar g_CvarPublicAddress;
ConVar g_CvarMissionId;
ConVar g_CvarExpeditionAutostart;
ConVar g_CvarExpeditionUnlimitedAmmo;
ConVar g_CvarExpeditionAutoReady;
ConVar g_CvarExpeditionRegenDelay;
ConVar g_CvarExpeditionRegenRate;
ConVar g_CvarExpeditionPressureInterval;
ConVar g_CvarReviveSeconds;
ConVar g_CvarReviveRadius;
ConVar g_CvarMvmPlayerSlots;
ConVar g_CvarMvmMaxConnected;
ConVar g_CvarMvmPopfile;
ConVar g_CvarVppAdsEnabled;
ConVar g_CvarVppAdsInterval;
ConVar g_CvarVppAdsUrl;
ConVar g_CvarMvmDefenders;
ConVar g_CvarMvmMaxConnectedPlayers;
ConVar g_CvarMvmMinPlayers;
ConVar g_CvarMvmEndless;

Handle g_SpawnTimer;
Handle g_SpawnCacheTimer;
Handle g_SyncTimer;
Handle g_HeartbeatTimer;
// The live match report for the website (live.inc), every 5 seconds.
Handle g_LiveTimer;
// The live radar (radar.inc): looks at the mercs every second while watched.
Handle g_RadarTimer;
Handle g_RulesTimer;
Handle g_VppAdsTimer;
Handle g_PressureTimer;
Handle g_ObjectiveTimer;
Handle g_ReviveTimer;

RenownMode g_Mode = Mode_Rift;
int g_Wave;
int g_TotalWaves;
bool g_RunActive;
// Whether aot.smx runs this map as AOT, and its mission (aot_bridge.inc).
bool g_RenownAotRuntime;
char g_RenownAotPopfile[RENOWN_MAX_RUN_MISSION];
float g_NextPressureAt;
// Game time since which a robot has stood in its spawn room without a break;
// 0 when it is not there (modes.inc TickRenownStuckRobots).
float g_RobotInSpawnSince[MAXPLAYERS + 1];
float g_NextStuckRobotCheckAt;
// Game time of the last cleared wave while an endless run waits for the next
// wave to roll in; 0 when not waiting (events.inc TickRenownRollingWave).
float g_RollingWaveClearedAt;
int g_ExpeditionPressureFlag = -1;
char g_CurrentMap[PLATFORM_MAX_PATH];
int g_RenownGemModelIndex[RENOWN_GEM_MODEL_COUNT];

int g_BotTier[MAXPLAYERS + 1];
int g_BotBaseHealth[MAXPLAYERS + 1];
int g_Stats[MAXPLAYERS + 1][Stat_Count];
bool g_StateLoaded[MAXPLAYERS + 1];
float g_LastDamageTime[MAXPLAYERS + 1];
int g_SyncSequence[MAXPLAYERS + 1];
int g_HeartbeatSequence;
int g_WeeklyBoostPeriod[MAXPLAYERS + 1];
int g_WeeklyBoostConsumed[MAXPLAYERS + 1];
bool g_DefenderBot[MAXPLAYERS + 1];
bool g_RenownNavCacheReady;
bool g_RenownEntControlNavReady;
bool g_RenownSourcePawnNavReady;
int g_RenownNavHidingSpots = -1; // nav mesh has hiding spots; -1: not looked yet
int g_RenownSpawnPersistedCount;
bool g_RespawnAtGrave[MAXPLAYERS + 1];
float g_GraveOrigins[MAXPLAYERS + 1][3];
char g_CurrentMission[RENOWN_MAX_RUN_MISSION];
char g_RunId[64];
char g_SyncedRunId[MAXPLAYERS + 1][sizeof(g_RunId)]; // the run of the merc's last sync (sync.inc)
float g_RunStartedAt;
int g_RunBestWave;
bool g_RunCompleted;
int g_RunStars;
int g_RunDucks;
float g_WaveStartedAt;
float g_RunPlayedSeconds; // waves in play only: GetRunDurationSeconds
bool g_RunWaveTimed;
int g_WaveStars[RENOWN_MAX_WAVE_RECORDS];
int g_ObjectiveBots[RENOWN_MAX_OBJECTIVE_BOTS] = { -1, -1 };
int g_ObjectiveBotKills;
float g_ObjectiveNextTaunt;
float g_ObjectiveNextRespawn;
float g_LastTimeSample;
int g_KeyHintTextMessage = -1;
char g_ObjectiveKey[64];
Handle g_ObjectiveBotTimer;
Handle g_SpellTimer;
Handle g_SkeletonTimer;

// Set by playlist.inc from the API at map start and cleared at map end.
// Without a playlist every modifier is off and the multiplier is 1.
int g_RenownModifierBits;
float g_RenownPlaylistXpMultiplier = 1.0;
// First wave this run was started at. Blitz jumps straight to a late wave,
// and star ratings scale by the waves actually played.
int g_RunStartWave = 1;

bool RenownModifierActive(RenownModifier modifier)
{
    return (g_RenownModifierBits & (1 << view_as<int>(modifier))) != 0;
}

int g_ContractCount;
// Long enough for a robot bounty's bonus objective id (78 characters today).
#define RENOWN_CONTRACT_ID_LENGTH 96
char g_ContractIds[RENOWN_MAX_CONTRACTS][RENOWN_CONTRACT_ID_LENGTH];
char g_ContractDisplayNames[RENOWN_MAX_CONTRACTS][96];
char g_ContractCadence[RENOWN_MAX_CONTRACTS][16];
char g_ContractMode[RENOWN_MAX_CONTRACTS][24];
char g_ContractMap[RENOWN_MAX_CONTRACTS][PLATFORM_MAX_PATH];
char g_ContractMission[RENOWN_MAX_CONTRACTS][96];
char g_ContractEvent[RENOWN_MAX_CONTRACTS][64];
char g_ContractActorField[RENOWN_MAX_CONTRACTS][32];
char g_ContractActorType[RENOWN_MAX_CONTRACTS][16];
char g_ContractAmountField[RENOWN_MAX_CONTRACTS][32];
char g_ContractFilterFields[RENOWN_MAX_CONTRACTS][RENOWN_MAX_CONTRACT_FILTERS][32];
// Long enough for "a|b|c" lists, such as every flamethrower's kill icon.
#define RENOWN_CONTRACT_FILTER_VALUE_LENGTH 160
char g_ContractFilterValues[RENOWN_MAX_CONTRACTS][RENOWN_MAX_CONTRACT_FILTERS][RENOWN_CONTRACT_FILTER_VALUE_LENGTH];
int g_ContractTarget[RENOWN_MAX_CONTRACTS];
// Contract points, as in TF2's own campaign contracts. One matching event is
// worth g_ContractPoints. A row with a parent is a bonus objective: it counts
// up to its own target, and every count pays its points into the parent.
// g_ContractParent is the parent's place in the list, RENOWN_CONTRACT_NO_PARENT
// for a contract of its own, or RENOWN_CONTRACT_ORPHAN when the parent named
// is missing, so the row never counts.
#define RENOWN_CONTRACT_NO_PARENT -1
#define RENOWN_CONTRACT_ORPHAN -2
#define RENOWN_CONTRACT_POINTS_MAX 1000
int g_ContractPoints[RENOWN_MAX_CONTRACTS];
int g_ContractParent[RENOWN_MAX_CONTRACTS];
char g_ContractParentIds[RENOWN_MAX_CONTRACTS][RENOWN_CONTRACT_ID_LENGTH];
char g_ContractRewardCosmetic[RENOWN_MAX_CONTRACTS][96];
int g_ContractProgress[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
int g_ContractPeriod[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
bool g_ContractCompleted[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
// The count a merc's progress stood at when it last came from elsewhere: the
// saved state as they joined, or a count their other servers shared
// (contracts_share.inc). What they earned here since is progress minus this.
int g_ContractShareBase[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];

// The season in force, from the API's server config. Until the API answers it
// is not known: season XP and season contracts are then left as stored, so a
// server that cannot reach the API keeps counting one season as before.
int g_RenownSeasonNumber = 0;
bool g_RenownSeasonKnown = false;

char g_HookedEvents[RENOWN_MAX_HOOKED_EVENTS][64];
int g_HookedEventCount;

// Australium bars, the one currency, live in the renown.tf wallet (bars.inc).
// Gameplay also uses tiered class and weapon tokens.
Cookie g_CookieClassTokens[9][RENOWN_TOKEN_TIER_COUNT];
Cookie g_CookieWeaponTokens[3][RENOWN_TOKEN_TIER_COUNT];
Cookie g_CookieCareerXp;
Cookie g_CookieSeasonXp;
Cookie g_CookieTeamSupportXp;
Cookie g_CookieTeamSupportSeasonXp;
Cookie g_CookieSeasonNumber;
Cookie g_CookieWeeklyBoostPeriod;
Cookie g_CookieWeeklyBoostConsumed;
Cookie g_CookieWeeklyDailyStreak;
Cookie g_CookieWeeklyBoostUnlocked;
Cookie g_CookieEquippedSpell;
Cookie g_CookieSpellTokens[RENOWN_MAX_SPELLS];
// The old spell balance (read, never written); whether it was told as bars.
Cookie g_CookieSpellShards;
Cookie g_CookieBarsConverted;
Cookie g_CookieSpellShopOwned[RENOWN_MAX_SPELL_SHOP_ITEMS];
Cookie g_CookieWeaponSpell[3];

// The map's own name, lower case. A Steam Workshop map runs under the name
// "workshop/<name>.ugc<id>"; every Renown record, contract and API call uses
// just <name>, the same way it does for a map in the maps folder.
void GetRenownMapName(char[] map, int maxlen)
{
    char raw[PLATFORM_MAX_PATH];
    GetCurrentMap(raw, sizeof(raw));
    if (!GetMapDisplayName(raw, map, maxlen))
    {
        strcopy(map, maxlen, raw);
    }
    LowercaseRenownString(map);
}

// ---- Test trace ---------------------------------------------------------------
//
// One line per moment the self-test checks (run and wave start and end, XP,
// robots, contracts, extraction, escort, bosses, revives, modifiers), so a
// mode can be proven working from the console without anyone playing:
//   [RENOWN TRACE] wave_clear wave=3 stars=2
// Only a test build (spcomp ... RENOWN_TESTS=1) prints them and hands them to
// the Renown_OnTrace forward that tests/renown_aot_selftest.sp listens to.
// Every build hands them to trace.inc, which sends the ones staff need to
// trace a report to renown.tf.
#if defined RENOWN_TESTS
GlobalForward g_RenownTraceForward;
#endif

void RenownTrace(const char[] kind, const char[] format = "", any ...)
{
#if defined RENOWN_TESTS
    char detail[256];
    VFormat(detail, sizeof(detail), format, 3);
    PrintToServer("[RENOWN TRACE] %s %s", kind, detail);
    if (g_RenownTraceForward == null)
    {
        g_RenownTraceForward = new GlobalForward("Renown_OnTrace", ET_Ignore, Param_String, Param_String);
    }
    Call_StartForward(g_RenownTraceForward);
    Call_PushString(kind);
    Call_PushString(detail);
    Call_Finish();
#else
    char detail[256];
    VFormat(detail, sizeof(detail), format, 3);
#endif
    ShipRenownTrace(kind, detail);
}
