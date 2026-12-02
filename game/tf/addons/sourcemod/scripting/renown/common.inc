#if defined _RENOWN_COMMON_INCLUDED
    #endinput
#endif
#define _RENOWN_COMMON_INCLUDED

#define RENOWN_VERSION "0.2.0"
// Keep in step with MAX_SERVER_CONTRACTS in packages/game-data/src/workshop.ts
// and with the contract limit of the sync schema on the API.
#define RENOWN_MAX_CONTRACTS 256
#define RENOWN_MAX_CONTRACT_FILTERS 4
#define RENOWN_MAX_HOOKED_EVENTS 96
#define RENOWN_MAX_PAYLOAD 8192
#define RENOWN_SPAWN_PARTICLE "teleporter_mvm_bot"
#define RENOWN_GEM_MODEL_COUNT 7
#define RENOWN_WEB_URL "https://renown.tf"
#define RENOWN_MVM_PLAYER_SLOTS 10
#define RENOWN_MVM_MAX_CONNECTED 32
#define RENOWN_HEALTH_TICK 0.25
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
#define RENOWN_EXPEDITION_AMMO_REGEN_ATTRIBUTE 112
#define RENOWN_EXPEDITION_AMMO_REGEN_VALUE 1.0
#define RENOWN_ENEMY_HEALTH_ATTRIBUTE 269
#define RENOWN_MAX_SPAWN_LOCATIONS 2048

enum RenownMode
{
    Mode_Rift,
    Mode_Expedition,
    Mode_Aot,
};

enum RenownTier
{
    Tier_Civilian,
    Tier_Freelance,
    Tier_Mercenary,
    Tier_Commando,
    Tier_Assassin,
    Tier_Elite,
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
    Modifier_Count,
};

enum RenownDropKind
{
    Drop_ClassToken,
    Drop_WeaponToken,
    Drop_SpellToken,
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
    Stat_Count,
};

// Gun Mettle grade order and colors. Elite is the rarest grade and the 2.0x cap.
float g_TierScale[Tier_Count] = { 1.0, 1.08, 1.18, 1.32, 1.58, 2.0 };
float g_TierHealth[Tier_Count] = { 1.0, 1.15, 1.5, 2.25, 3.5, 5.5 };
int g_TierColors[Tier_Count][3] =
{
    { 176, 195, 217 },
    { 94, 152, 217 },
    { 75, 105, 255 },
    { 136, 71, 255 },
    { 201, 90, 217 },
    { 235, 75, 75 },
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
    "object_spawned",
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
    "mvm_kill_robot",
    "mvm_tank_destroyed_by_players",
    "mvm_kill_robot_delivering_bomb",
    "mvm_bomb_carrier_killed",
    "mvm_sentrybuster_killed",
    "mvm_sentrybuster_detonate",
    "mvm_bomb_reset_by_player",
    "mvm_bomb_deploy_reset_by_player",
    "mvm_begin_wave",
    "mvm_wave_complete",
    "mvm_adv_wave_complete_no_gates",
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
ArrayList g_SpellDrops;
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
ConVar g_CvarRandomizeVariantSpawns;
ConVar g_CvarReviveSeconds;
ConVar g_CvarReviveRadius;
ConVar g_CvarMvmPlayerSlots;
ConVar g_CvarMvmMaxConnected;
ConVar g_CvarMvmPopfile;
ConVar g_CvarTopdownCamera;
ConVar g_CvarVppAdsEnabled;
ConVar g_CvarVppAdsInterval;
ConVar g_CvarVppAdsUrl;
ConVar g_CvarMvmDefenders;
ConVar g_CvarMvmMaxConnectedPlayers;
ConVar g_CvarMvmMinPlayers;
ConVar g_CvarMvmEndless;
ConVar g_CvarAotEnabled;
ConVar g_CvarAotPopfile;

Handle g_SpawnTimer;
Handle g_SpawnCacheTimer;
Handle g_SyncTimer;
Handle g_HeartbeatTimer;
// The live match report for the website (live.inc), every 5 seconds.
Handle g_LiveTimer;
Handle g_RulesTimer;
Handle g_VppAdsTimer;
Handle g_PressureTimer;
Handle g_ObjectiveTimer;
Handle g_ReviveTimer;

RenownMode g_Mode = Mode_Rift;
int g_Wave;
int g_TotalWaves;
bool g_RunActive;
bool g_CustomThreatLoop;
bool g_RenownAotRuntime;
char g_RenownAotPopfile[RENOWN_MAX_RUN_MISSION];
float g_NextPressureAt;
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
int g_RenownSpawnPersistedCount;
bool g_RespawnAtGrave[MAXPLAYERS + 1];
float g_GraveOrigins[MAXPLAYERS + 1][3];
char g_CurrentMission[RENOWN_MAX_RUN_MISSION];
char g_RunId[64];
float g_RunStartedAt;
int g_RunBestWave;
bool g_RunCompleted;
int g_RunStars;
int g_RunDucks;
float g_WaveStartedAt;
int g_WaveStars[RENOWN_MAX_WAVE_RECORDS];
int g_ObjectiveBots[RENOWN_MAX_OBJECTIVE_BOTS] = { -1, -1 };
int g_ObjectiveBotKills;
float g_ObjectiveNextTaunt;
float g_ObjectiveNextRespawn;
float g_LastTimeSample;
float g_NextRandomEventAt;
float g_RandomEventEndsAt;
int g_RandomEventMultiplier;
char g_RandomEventName[64];
int g_KeyHintTextMessage = -1;
char g_ObjectiveKey[64];
Handle g_ObjectiveBotTimer;
Handle g_RandomEventTimer;
Handle g_SpellTimer;
Handle g_SkeletonTimer;
int g_TopdownCamera[MAXPLAYERS + 1];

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
char g_ContractIds[RENOWN_MAX_CONTRACTS][64];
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
char g_ContractParentIds[RENOWN_MAX_CONTRACTS][64];
char g_ContractRewardCosmetic[RENOWN_MAX_CONTRACTS][96];
int g_ContractProgress[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
int g_ContractPeriod[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];
bool g_ContractCompleted[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];

char g_HookedEvents[RENOWN_MAX_HOOKED_EVENTS][64];
int g_HookedEventCount;

// Australium Bars are premium shop balance only and are never written by this
// plugin. Gameplay uses tiered class and weapon tokens instead.
Cookie g_CookieClassTokens[9][RENOWN_TOKEN_TIER_COUNT];
Cookie g_CookieWeaponTokens[3][RENOWN_TOKEN_TIER_COUNT];
Cookie g_CookieCareerXp;
Cookie g_CookieSeasonXp;
Cookie g_CookieTeamSupportXp;
Cookie g_CookieTeamSupportSeasonXp;
Cookie g_CookieWeeklyBoostPeriod;
Cookie g_CookieWeeklyBoostConsumed;
Cookie g_CookieWeeklyDailyStreak;
Cookie g_CookieWeeklyBoostUnlocked;
Cookie g_CookieEquippedSpell;
Cookie g_CookieSpellTokens[RENOWN_MAX_SPELLS];
Cookie g_CookieSpellShards;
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
