#if defined _RENOWN_MVM_STATS_INCLUDED
    #endinput
#endif
#define _RENOWN_MVM_STATS_INCLUDED

// The MvM stats past the 33 in common.inc: TF2's own Mann vs. Machine
// scoreboard (Score, Damage to tanks, the four parts of Support) and what
// game events tell about each merc. The keys are game-data's MVM_STAT_KEYS
// (packages/game-data/src/mvm-stats.ts), in the same order, and the API adds
// what each one grew by to the merc's career, season and community totals
// (apps/server/src/stat-totals-store.ts). Like g_Stats they are this server's
// running counts for the merc, kept in SQLite (mvm_stats_store.inc).

enum RenownMvmStat
{
    MvmStat_TankDamage,
    MvmStat_MedicRobotsKilled,
    MvmStat_BombCarriersKilled,
    MvmStat_CritKills,
    MvmStat_SentryKills,
    MvmStat_AmmoFired,
    MvmStat_MarkedForDeath,
    MvmStat_DamageAssist,
    MvmStat_HealingAssist,
    MvmStat_DamageBlocked,
    MvmStat_BonusPoints,
    MvmStat_SupportPoints,
    MvmStat_Points,
    MvmStat_UberchargesDeployed,
    MvmStat_ShieldDamageBlocked,
    MvmStat_CanteensShared,
    MvmStat_TeleportsProvided,
    MvmStat_UpgradesBought,
    MvmStat_UpgradeCredits,
    MvmStat_Buybacks,
    MvmStat_BuybackCredits,
    MvmStat_CanteensUsed,
    MvmStat_WavesLost,
    MvmStat_TopWaves,
    MvmStat_FlawlessVictories,
    MvmStat_HealingReceived,
    MvmStat_HealthOnHit,
    // What each class does (class_stats.inc).
    MvmStat_RobotsMilked,
    MvmStat_RobotsJarated,
    MvmStat_BannersDeployed,
    MvmStat_AlliesBuffed,
    MvmStat_ProjectilesReflected,
    MvmStat_RobotsAirblasted,
    MvmStat_HeadsCollected,
    MvmStat_StickybombKills,
    MvmStat_ProjectilesDestroyed,
    MvmStat_MinigunKills,
    MvmStat_RobotsSapped,
    MvmStat_Count,
};

char g_MvmStatJsonNames[MvmStat_Count][] =
{
    "tankDamage",
    "medicRobotsKilled",
    "bombCarriersKilled",
    "critKills",
    "sentryKills",
    "ammoFired",
    "markedForDeath",
    "damageAssist",
    "healingAssist",
    "damageBlocked",
    "bonusPoints",
    "supportPoints",
    "points",
    "uberchargesDeployed",
    "shieldDamageBlocked",
    "canteensShared",
    "teleportsProvided",
    "upgradesBought",
    "upgradeCredits",
    "buybacks",
    "buybackCredits",
    "canteensUsed",
    "wavesLost",
    "topWaves",
    "flawlessVictories",
    "healingReceived",
    "healthOnHit",
    "robotsMilked",
    "robotsJarated",
    "bannersDeployed",
    "alliesBuffed",
    "projectilesReflected",
    "robotsAirblasted",
    "headsCollected",
    "stickybombKills",
    "projectilesDestroyed",
    "minigunKills",
    "robotsSapped",
};

// player_death crit_type for a full critical hit (resource/modevents.res).
#define RENOWN_MVM_CRIT_FULL 2
// The stars of a wave cleared with the best score (wave_pars.inc).
#define RENOWN_MVM_TOP_WAVE_STARS 5
// TF2 drops the bomb in the same frame as the carrier's death; a drop this
// recent still makes the dead robot its carrier.
#define RENOWN_MVM_BOMB_DROP_GRACE 0.1

int g_MvmStats[MAXPLAYERS + 1][MvmStat_Count];
// The bomb: who holds it now, and when each robot last let go of it.
bool g_MvmBombCarrier[MAXPLAYERS + 1];
float g_MvmBombDroppedAt[MAXPLAYERS + 1];
// Cash before an MVM_Upgrade command, to see what it cost.
int g_MvmCashBeforeUpgrade[MAXPLAYERS + 1];
// The run (g_LiveRunSerial) in which a wave was lost or a merc died: it can
// no longer be flawless.
int g_MvmFlawedRunSerial = -1;

void AddMvmStat(int client, RenownMvmStat stat, int amount)
{
    if (!IsRenownPlayer(client) || stat < MvmStat_TankDamage || stat >= MvmStat_Count || amount <= 0)
    {
        return;
    }
    g_MvmStats[client][stat] = SaturatingAdd(g_MvmStats[client][stat], amount);
}

void ResetRenownMvmStats(int client)
{
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        g_MvmStats[client][stat] = 0;
    }
    g_MvmBombCarrier[client] = false;
    g_MvmBombDroppedAt[client] = 0.0;
    g_MvmCashBeforeUpgrade[client] = -1;
    ResetRenownMvmScoreboardClient(client);
}

int FindRenownMvmStat(const char[] key)
{
    for (RenownMvmStat stat = MvmStat_TankDamage; stat < MvmStat_Count; stat++)
    {
        if (StrEqual(g_MvmStatJsonNames[stat], key))
        {
            return view_as<int>(stat);
        }
    }
    return -1;
}

void InitRenownMvmStats()
{
    // The events below are this file's alone. player_death, player_healed
    // and the wave events arrive through events.inc, which knows whether the
    // victim was a robot and whether a wave was being played.
    HookEventEx("player_chargedeployed", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("medigun_shield_blocked_damage", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("mvm_medic_powerup_shared", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("player_teleported", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("player_buyback", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("player_used_powerup_bottle", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("mvm_scout_marked_for_death", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("player_healonhit", Event_RenownMvmStat, EventHookMode_Post);
    HookEventEx("teamplay_flag_event", Event_RenownMvmStat, EventHookMode_Post);
    InitRenownClassStats();
    InitRenownMvmScoreboard();
}

public void Event_RenownMvmStat(Event event, const char[] name, bool dontBroadcast)
{
    if (StrEqual(name, "player_chargedeployed"))
    {
        AddMvmStat(ResolveEventClient(event, "userid"), MvmStat_UberchargesDeployed, 1);
    }
    else if (StrEqual(name, "medigun_shield_blocked_damage"))
    {
        AddMvmStat(ResolveEventClient(event, "userid"), MvmStat_ShieldDamageBlocked, RoundToFloor(event.GetFloat("damage")));
    }
    else if (StrEqual(name, "mvm_medic_powerup_shared"))
    {
        int client = ResolveEventClient(event, "player");
        AddMvmStat(client, MvmStat_CanteensShared, 1);
        NoteRenownCanteenShared(client);
    }
    else if (StrEqual(name, "player_teleported"))
    {
        // Another merc on this merc's teleporter; a robot's teleporter
        // belongs to a bot, which is no merc.
        int builder = ResolveEventClient(event, "builderid");
        int user = ResolveEventClient(event, "userid");
        if (user != builder && IsRenownPlayer(user))
        {
            AddMvmStat(builder, MvmStat_TeleportsProvided, 1);
        }
    }
    else if (StrEqual(name, "player_buyback"))
    {
        int client = ResolveEventClient(event, "player");
        AddMvmStat(client, MvmStat_Buybacks, 1);
        AddMvmStat(client, MvmStat_BuybackCredits, event.GetInt("cost"));
    }
    else if (StrEqual(name, "player_used_powerup_bottle"))
    {
        int client = ResolveEventClient(event, "player");
        AddMvmStat(client, MvmStat_CanteensUsed, 1);
        // Which kind it was (canteens.inc).
        NoteRenownCanteenUsed(client, event.GetInt("type"));
    }
    else if (StrEqual(name, "mvm_scout_marked_for_death"))
    {
        AddMvmStat(ResolveEventClient(event, "player"), MvmStat_MarkedForDeath, 1);
    }
    else if (StrEqual(name, "player_healonhit"))
    {
        AddMvmStat(ResolveEventClient(event, "entindex"), MvmStat_HealthOnHit, event.GetInt("amount"));
    }
    else if (StrEqual(name, "teamplay_flag_event"))
    {
        NoteRenownMvmBombEvent(ResolveEventClient(event, "player"), event.GetInt("eventtype"));
    }
}

// teamplay_flag_event types: 1 picked up, 2 captured, 4 dropped.
void NoteRenownMvmBombEvent(int client, int eventType)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    if (eventType == 1)
    {
        g_MvmBombCarrier[client] = true;
        return;
    }
    if (eventType == 4 && g_MvmBombCarrier[client])
    {
        g_MvmBombDroppedAt[client] = GetGameTime();
    }
    g_MvmBombCarrier[client] = false;
}

// From RenownRobotsMapStart. A robot that held the bomb when the map ended
// never dropped it, and the game clock starts over, so an old drop time would
// lie ahead. The next robot in that slot has no bomb yet.
void ResetRenownMvmBombs()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_MvmBombCarrier[client] = false;
        g_MvmBombDroppedAt[client] = 0.0;
    }
}

bool WasRenownMvmBombCarrier(int victim)
{
    if (g_MvmBombCarrier[victim])
    {
        return true;
    }
    float droppedAt = g_MvmBombDroppedAt[victim];
    return droppedAt > 0.0 && GetGameTime() - droppedAt <= RENOWN_MVM_BOMB_DROP_GRACE;
}

// A sentry gun of any level, or a Mini-Sentry, made the kill.
bool IsRenownMvmSentryKill(Event event)
{
    int inflictor = event.GetInt("inflictor_entindex");
    char className[64];
    if (inflictor > MaxClients && IsValidEntity(inflictor) && GetEntityClassname(inflictor, className, sizeof(className)) && StrEqual(className, "obj_sentrygun"))
    {
        return true;
    }
    event.GetString("weapon_logclassname", className, sizeof(className));
    return StrContains(className, "obj_sentrygun") == 0 || StrEqual(className, "obj_minisentry");
}

// A robot died (events_players.inc), before its tier is forgotten.
void CountRenownMvmRobotKill(int attacker, int victim, Event event)
{
    if (victim >= 1 && victim <= MaxClients)
    {
        bool carrier = WasRenownMvmBombCarrier(victim);
        g_MvmBombCarrier[victim] = false;
        g_MvmBombDroppedAt[victim] = 0.0;
        if (!IsRenownPlayer(attacker))
        {
            return;
        }
        if (carrier)
        {
            AddMvmStat(attacker, MvmStat_BombCarriersKilled, 1);
            // "Stop 3 bomb carriers": TF2's own event leaves out a carrier
            // that is still walking (IsRenownOwnEvent).
            if (!g_RenownEventUncounted)
            {
                AdvanceRenownPluginEventContracts(attacker, "mvm_kill_robot_delivering_bomb", 1, "");
            }
        }
        if (TF2_GetPlayerClass(victim) == TFClass_Medic)
        {
            AddMvmStat(attacker, MvmStat_MedicRobotsKilled, 1);
        }
    }
    if (event.GetInt("crit_type") == RENOWN_MVM_CRIT_FULL)
    {
        AddMvmStat(attacker, MvmStat_CritKills, 1);
    }
    if (IsRenownMvmSentryKill(event))
    {
        AddMvmStat(attacker, MvmStat_SentryKills, 1);
    }
    CountRenownClassStatKill(attacker, event);
}

// A merc died for real (no Dead Ringer feign): the run is not flawless.
void OnRenownMvmMercDeath()
{
    if (g_RunActive)
    {
        g_MvmFlawedRunSerial = g_LiveRunSerial;
    }
}

// player_healed, the patient's side.
void CountRenownMvmHealingReceived(int patient, int amount)
{
    AddMvmStat(patient, MvmStat_HealingReceived, amount);
}

// A wave that was being played was lost: every merc on the team lost it.
void CountRenownMvmWaveLost()
{
    OnRenownRandomizerWaveLost();
    g_MvmFlawedRunSerial = g_LiveRunSerial;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownLiveMerc(client) && IsRenownPlayer(client))
        {
            AddMvmStat(client, MvmStat_WavesLost, 1);
        }
    }
}

// A wave was cleared (events_waves.inc): with every star, it is a top wave
// for each merc it was credited to (wave_credit.inc).
void CountRenownMvmWaveCleared(int stars)
{
    // Randomizer and Odd Jobs (playlist_play_modifiers.inc).
    OnRenownPlayWaveCleared();
    if (stars < RENOWN_MVM_TOP_WAVE_STARS)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_WaveCreditCleared[client])
        {
            AddMvmStat(client, MvmStat_TopWaves, 1);
        }
    }
}

bool IsRenownMvmRunFlawless()
{
    return g_MvmFlawedRunSerial != g_LiveRunSerial;
}

// A merc completed the run (leaderboards.inc).
void CountRenownMvmMissionWon(int client)
{
    if (IsRenownMvmRunFlawless())
    {
        AddMvmStat(client, MvmStat_FlawlessVictories, 1);
    }
}

// Every primary and secondary attack is one round fired. Melee swings are
// not ammo.
public Action TF2_CalcIsAttackCritical(int client, int weapon, char[] weaponname, bool &result)
{
    if (IsRenownPlayer(client) && weapon > MaxClients && (GetPlayerWeaponSlot(client, 0) == weapon || GetPlayerWeaponSlot(client, 1) == weapon))
    {
        AddMvmStat(client, MvmStat_AmmoFired, 1);
    }
    return Plugin_Continue;
}

// An upgrade station's purchase: the cash it took is what the upgrades cost.
public Action OnClientCommandKeyValues(int client, KeyValues kv)
{
    // Defender Bots' shopping, steered (bot_shop.inc).
    SteerRenownBotShop(client, kv);
    char command[32];
    kv.GetSectionName(command, sizeof(command));
    HoldRenownRefundCash(client, command);
    g_MvmCashBeforeUpgrade[client] = StrEqual(command, "MVM_Upgrade", false) && IsRenownPlayer(client) ? GetEntProp(client, Prop_Send, "m_nCurrency") : -1;
    return Plugin_Continue;
}

public void OnClientCommandKeyValues_Post(int client, KeyValues kv)
{
    NoteRenownBotShopResult(client);
    SettleRenownRefundCash(client);
    NoteRenownRandomizerRespec(client, kv);
    int before = g_MvmCashBeforeUpgrade[client];
    g_MvmCashBeforeUpgrade[client] = -1;
    if (before < 0 || !IsClientInGame(client))
    {
        return;
    }
    int spent = before - GetEntProp(client, Prop_Send, "m_nCurrency");
    NoteRenownRandomizerSpend(client, kv, spent);
    if (spent <= 0)
    {
        // A refund or a purchase the station turned down.
        return;
    }
    AddMvmStat(client, MvmStat_UpgradesBought, CountRenownMvmUpgrades(kv));
    AddMvmStat(client, MvmStat_UpgradeCredits, spent);
    TouchRenownWaveAfk(client);
}

// The upgrades one MVM_Upgrade command buys: each "Upgrade" key with a count
// above 0. At least one, since cash was spent.
int CountRenownMvmUpgrades(KeyValues kv)
{
    int bought = 0;
    if (kv.GotoFirstSubKey())
    {
        do
        {
            char key[32];
            kv.GetSectionName(key, sizeof(key));
            int count = kv.GetNum("count", 1);
            if (StrEqual(key, "Upgrade", false) && count > 0)
            {
                bought += count;
            }
        }
        while (kv.GotoNextKey());
        kv.GoBack();
    }
    return bought > 0 ? bought : 1;
}

#include "renown/class_stats.inc"

#include "renown/mvm_stats_store.inc"

#include "renown/bot_shop.inc"

#include "renown/canteens.inc"
