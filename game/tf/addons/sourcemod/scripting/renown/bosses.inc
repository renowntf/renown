#if defined _RENOWN_BOSSES_INCLUDED
    #endinput
#endif
#define _RENOWN_BOSSES_INCLUDED

// Halloween bosses as side objectives.
//
// Every few cleared waves, a TF2 Halloween boss crashes the next wave: the
// Horseless Headless Horsemann, MONOCULUS!, Merasmus or the Skeleton King.
// It appears a little after the wave starts, somewhere the robots also
// arrive, at a distance from the mercs. The mercs have renown_bosses_seconds
// to take it down while the robots keep coming. Everyone on RED who hit it,
// and a Medic who was healing one of them, gets renown_bosses_xp. If time
// runs out it leaves, and nobody gets anything.
//
//   - Expeditions: a boss every renown_bosses_every cleared waves.
//   - Missions, Blitz and Elite Ops: only with renown_bosses_missions, or in
//     a window with the Haunted modifier, which brings one every other wave
//     in any mode.
//   - The Horsemann, MONOCULUS! and Merasmus attack anyone in reach, robots
//     included, as they do in TF2. The Skeleton King fights for BLU and only
//     goes after the mercs. MONOCULUS! stays on the Halloween team: on RED or
//     BLU, TF2 turns it into the small spell version.
//
// The bosses are TF2's own entities, so they look, sound and fight exactly as
// they do on the Halloween maps, health bar included.
//
// Each boss has a page in the Collector's Book. Every merc on RED when it
// arrives has met it, and every merc credited when it goes down has defeated
// it. Both counts go to the API in the robot report (robots.inc), under the
// class "halloween".

#define RENOWN_BOSS_COUNT 4
#define RENOWN_BOSS_HORSEMANN 0
#define RENOWN_BOSS_MONOCULUS 1
#define RENOWN_BOSS_MERASMUS 2
#define RENOWN_BOSS_SKELETON_KING 3
// TF2's team for its Halloween bosses (TF_TEAM_HALLOWEEN).
#define RENOWN_BOSS_TEAM_HALLOWEEN 5
#define RENOWN_BOSS_TEAM_HALLOWEEN_TEXT "5"
// The Haunted modifier brings a boss every this many cleared waves.
#define RENOWN_BOSS_HAUNTED_EVERY 2
// Where a boss may appear: this far from the nearest merc at least and at
// most, best near the middle.
#define RENOWN_BOSS_MIN_DISTANCE 700.0
#define RENOWN_BOSS_MAX_DISTANCE 2400.0
#define RENOWN_BOSS_BEST_DISTANCE 1300.0
#define RENOWN_BOSS_SAMPLES 14
// MONOCULUS! and Merasmus leave by themselves when TF2's own timer runs out.
// Renown only steps in if they are still there this long after.
#define RENOWN_BOSS_ESCAPE_GRACE 8.0
#define RENOWN_BOSS_VANISH_PARTICLE "ghost_appearation"
#define RENOWN_BOSS_SOUND_DEFEATED "mvm/mvm_bought_upgrade.wav"

char g_RenownBossIds[RENOWN_BOSS_COUNT][] = { "horsemann", "monoculus", "merasmus", "skeleton_king" };
// The Collector's Book: the id and the name a boss is logged under. Keep in
// step with HALLOWEEN_BOSSES in packages/game-data/src/halloween-bosses.ts;
// the API refuses any other pair.
#define RENOWN_BOSS_LOG_CLASS 11
char g_RenownBossBookIds[RENOWN_BOSS_COUNT][] = { "halloween-horsemann", "halloween-monoculus", "halloween-merasmus", "halloween-skeleton-king" };
char g_RenownBossBookNames[RENOWN_BOSS_COUNT][] = { "Horseless Headless Horsemann", "MONOCULUS!", "Merasmus", "Skeleton King" };
char g_RenownBossNames[RENOWN_BOSS_COUNT][] = { "the Horseless Headless Horsemann", "MONOCULUS!", "Merasmus", "the Skeleton King" };
char g_RenownBossTitles[RENOWN_BOSS_COUNT][] = { "THE HORSELESS HEADLESS HORSEMANN", "MONOCULUS!", "MERASMUS", "THE SKELETON KING" };
char g_RenownBossClassnames[RENOWN_BOSS_COUNT][] = { "headless_hatman", "eyeball_boss", "merasmus", "tf_zombie" };
// Health: a base, and more for every merc on RED.
int g_RenownBossBaseHealth[RENOWN_BOSS_COUNT] = { 3000, 4000, 6000, 2500 };
int g_RenownBossHealthPerMerc[RENOWN_BOSS_COUNT] = { 1200, 1400, 1800, 800 };

char g_RenownBossModels[][] =
{
    "models/bots/headless_hatman.mdl",
    "models/weapons/c_models/c_bigaxe/c_bigaxe.mdl",
    "models/props_halloween/halloween_demoeye.mdl",
    "models/props_halloween/eyeball_projectile.mdl",
    "models/bots/merasmus/merasmus.mdl",
    "models/props_halloween/bombonomicon.mdl",
    "models/props_lakeside_event/bomb_temp.mdl",
    "models/props_lakeside_event/bomb_temp_hat.mdl",
    "models/bots/skeleton_sniper_boss/skeleton_sniper_boss.mdl",
};

char g_RenownBossSounds[][] =
{
    "Halloween.HeadlessBossAlert", "Halloween.HeadlessBossAttack", "Halloween.HeadlessBossAxeHitFlesh",
    "Halloween.HeadlessBossAxeHitWorld", "Halloween.HeadlessBossBoo", "Halloween.HeadlessBossDeath",
    "Halloween.HeadlessBossDying", "Halloween.HeadlessBossFootfalls", "Halloween.HeadlessBossLaugh",
    "Halloween.HeadlessBossPain", "Halloween.HeadlessBossSpawn", "Halloween.HeadlessBossSpawnRumble",
    "Halloween.EyeballBossAcquiredVictim", "Halloween.EyeballBossBecomeAlert", "Halloween.EyeballBossBecomeEnraged",
    "Halloween.EyeballBossBigLaugh", "Halloween.EyeballBossCalmDown", "Halloween.EyeballBossDie",
    "Halloween.EyeballBossEscapeImminent", "Halloween.EyeballBossEscapeSoon", "Halloween.EyeballBossEscaped",
    "Halloween.EyeballBossIdle", "Halloween.EyeballBossLaugh", "Halloween.EyeballBossRage",
    "Halloween.EyeballBossStunRecover", "Halloween.EyeballBossStunned", "Halloween.EyeballBossTeleport",
    "Halloween.TeleportVortex.EyeballMovedVortex", "Halloween.TeleportVortex.EyeballDiedVortex",
    "Halloween.MerasmusAppears", "Halloween.MerasmusBanish", "Halloween.MerasmusBombTaunt",
    "Halloween.MerasmusBossSpawn", "Halloween.MerasmusCastFireSpell", "Halloween.MerasmusCastJarateSpell",
    "Halloween.MerasmusCastJarateSpellRare", "Halloween.MerasmusCastBleedingSpell", "Halloween.MerasmusDepart",
    "Halloween.MerasmusDepartRare", "Halloween.MerasmusDiscovered", "Halloween.MerasmusGrenadeThrow",
    "Halloween.MerasmusGrenadeThrowRare", "Halloween.MerasmusHidden", "Halloween.MerasmusHiddenRare",
    "Halloween.MerasmusHitByBomb", "Halloween.MerasmusHitByBombRare", "Halloween.MerasmusInitiateHiding",
    "Halloween.MerasmusLaunchSpell", "Halloween.MerasmusLoop", "Halloween.MerasmusStaffAttack",
    "Halloween.MerasmusStaffAttackRare", "Halloween.MerasmusTauntFakeProp", "Halloween.Merasmus_Death",
    "Halloween.Merasmus_Float", "Halloween.Merasmus_Hiding_Explode", "Halloween.Merasmus_Spell",
    "Halloween.Merasmus_Stun", "Halloween.Merasmus_TP_In", "Halloween.Merasmus_TP_Out",
    "Halloween.skeleton_laugh_giant", "Halloween.skeleton_break", "Halloween.spell_spawn_boss",
    "Halloween.spell_spawn_boss_disappear",
};

ConVar g_CvarBosses;
ConVar g_CvarBossesEvery;
ConVar g_CvarBossesMissions;
ConVar g_CvarBossesSeconds;
ConVar g_CvarBossesXp;
ConVar g_CvarBossesDelay;

// The boss on the map, or INVALID_ENT_REFERENCE.
int g_BossEntity = INVALID_ENT_REFERENCE;
int g_BossType = -1;
int g_BossLastType = -1;
float g_BossEndsAt;
// Its health after the last hit, to tell a death from leaving.
int g_BossLastHealth;
// Damage each merc did to the boss on the map.
int g_BossDamage[MAXPLAYERS + 1];
// Cleared waves since the last boss, and whether one comes with the next wave.
int g_BossWavesSince;
bool g_BossPending;
int g_BossCountedWave;
float g_BossCountedAt;
// Bumped whenever the boss state is thrown away, so a delayed spawn from
// before does nothing.
int g_BossSerial;
// The Skeleton King comes out of a spawner: the spawner, where it stands and
// until when its skeleton is waited for.
int g_BossSpawner = INVALID_ENT_REFERENCE;
float g_BossSpawnerOrigin[3];
float g_BossSpawnerUntil;
int g_BossPendingMercs;

void CreateRenownBossConVars()
{
    g_CvarBosses = CreateConVar("renown_bosses", "1", "Halloween bosses crash a wave as a side objective (Expeditions, and Missions with renown_bosses_missions or the Haunted modifier)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarBossesEvery = CreateConVar("renown_bosses_every", "4", "Cleared waves between two Halloween bosses", FCVAR_NOTIFY, true, 1.0, true, 50.0);
    g_CvarBossesMissions = CreateConVar("renown_bosses_missions", "0", "Halloween bosses in Missions too, not only in Expeditions", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarBossesSeconds = CreateConVar("renown_bosses_seconds", "120", "Seconds the mercs have to take a Halloween boss down before it leaves", FCVAR_NOTIFY, true, 30.0, true, 600.0);
    g_CvarBossesXp = CreateConVar("renown_bosses_xp", "250", "XP for each merc who helped take a Halloween boss down", FCVAR_NOTIFY, true, 0.0, true, 5000.0);
    g_CvarBossesDelay = CreateConVar("renown_bosses_delay", "20", "Seconds into the wave before the Halloween boss appears", FCVAR_NOTIFY, true, 0.0, true, 120.0);
}

void InitRenownBosses()
{
    RegAdminCmd("sm_renown_boss", CommandRenownBoss, ADMFLAG_CHEATS, "Bring a Halloween boss now: sm_renown_boss [horsemann|monoculus|merasmus|skeleton_king]");
    HookEventEx("npc_hurt", Event_RenownBossHurt, EventHookMode_Post);
    HookEventEx("pumpkin_lord_killed", Event_RenownBossKilled, EventHookMode_Post);
    HookEventEx("eyeball_boss_killed", Event_RenownBossKilled, EventHookMode_Post);
    HookEventEx("merasmus_killed", Event_RenownBossKilled, EventHookMode_Post);
    HookEventEx("eyeball_boss_escaped", Event_RenownBossEscaped, EventHookMode_Post);
    HookEventEx("merasmus_escaped", Event_RenownBossEscaped, EventHookMode_Post);
#if defined RENOWN_TESTS
    InitRenownBossLiveTests();
#endif
}

void RenownBossesMapStart()
{
    for (int index = 0; index < sizeof(g_RenownBossModels); index++)
    {
        PrecacheModel(g_RenownBossModels[index], true);
    }
    for (int index = 0; index < sizeof(g_RenownBossSounds); index++)
    {
        PrecacheScriptSound(g_RenownBossSounds[index]);
    }
    PrecacheSound(RENOWN_BOSS_SOUND_DEFEATED, true);
    // The map change removed the entities already.
    g_BossEntity = INVALID_ENT_REFERENCE;
    g_BossSpawner = INVALID_ENT_REFERENCE;
    g_BossType = -1;
    g_BossPending = false;
    g_BossWavesSince = 0;
    g_BossCountedWave = 0;
    g_BossCountedAt = 0.0;
    g_BossSerial++;
}

bool IsRenownHauntedActive()
{
    return RenownModifierActive(Modifier_Haunted);
}

// True while this map can bring Halloween bosses.
bool IsRenownBossesActive()
{
    if (g_CvarBosses == null || !GetConVarBool(g_CvarBosses))
    {
        return false;
    }
    if (IsRenownHauntedActive() || g_Mode == Mode_Expedition)
    {
        return true;
    }
    return g_Mode == Mode_Rift && g_CvarBossesMissions != null && GetConVarBool(g_CvarBossesMissions);
}

int GetRenownBossesEvery()
{
    if (IsRenownHauntedActive())
    {
        return RENOWN_BOSS_HAUNTED_EVERY;
    }
    return GetConVarInt(g_CvarBossesEvery);
}

int GetRenownBossEntity()
{
    if (g_BossEntity == INVALID_ENT_REFERENCE)
    {
        return -1;
    }
    int entity = EntRefToEntIndex(g_BossEntity);
    return entity == INVALID_ENT_REFERENCE ? -1 : entity;
}

int FindRenownBossType(const char[] id)
{
    for (int type = 0; type < RENOWN_BOSS_COUNT; type++)
    {
        if (StrEqual(id, g_RenownBossIds[type], false))
        {
            return type;
        }
    }
    return -1;
}

int CountRenownBossMercs()
{
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotMerc(client))
        {
            mercs++;
        }
    }
    return mercs < 1 ? 1 : mercs;
}

// A line for the merc's HUD while a boss is on the map.
bool FormatRenownBossLine(char[] buffer, int maxlen)
{
    if (GetRenownBossEntity() == -1 || g_BossType < 0)
    {
        return false;
    }
    int left = RoundToCeil(g_BossEndsAt - GetGameTime());
    if (left < 0)
    {
        left = 0;
    }
    FormatEx(buffer, maxlen, "%s · %d:%02d left", g_RenownBossTitles[g_BossType], left / 60, left % 60);
    return true;
}

#include "renown/bosses_arrival.inc"

#include "renown/bosses_summon.inc"

#include "renown/bosses_end.inc"

#include "renown/bosses_book.inc"
