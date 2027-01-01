#if defined _RENOWN_PLAYLIST_SQUAD_MODIFIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_SQUAD_MODIFIERS_INCLUDED

// Playlists: Crits Only, Instant Respawn, Big and Tiny, Class Wars and Fast
// Hands (#195), and the one place where these and Fog (playlist_fog.inc) go on
// and come off.
// Included from playlist.inc.
//
// On: SetRenownModifiers for everyone who is alive, and a moment after each
// spawn. Off: SetRenownModifiers without the bit, and the plugin's unload. A
// map change takes every player's entity with it, so there the plugin only
// forgets what it had set.

#define RENOWN_INSTANT_RESPAWN_DELAY 0.5
// A merc's weapons and spawn point are settled by then.
#define RENOWN_MERC_MODIFIER_DELAY 0.1
// After TF2's population spawner set the robot's size and after the charge
// roll (tiers.inc), so the size multiplies both.
#define RENOWN_ROBOT_MODIFIER_DELAY 0.25
#define RENOWN_BIG_ROBOT_SCALE 1.35
#define RENOWN_TINY_MERC_SCALE 0.7
// TF2's "move speed penalty" and "reload time increased" with the values
// turned round. Upgrades and items use other attributes for both, so these
// two never overwrite one a merc paid for.
#define RENOWN_ATTRIBUTE_MOVE_SPEED 54
#define RENOWN_ATTRIBUTE_RELOAD_TIME 96
#define RENOWN_FAST_HANDS_SPEED 1.2
#define RENOWN_FAST_HANDS_RELOAD 0.6
// A merc is put on the rolled class at most this often.
#define RENOWN_CLASS_FIX_SECONDS 2.0

// By TFClassType: what a merc reads, and TF2's own word for joinclass.
char g_RenownClassLabels[][] = { "", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };
char g_RenownJoinClassNames[][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavyweapons", "pyro", "spy", "engineer" };

// Classes a squad of nothing else can clear a mission with.
TFClassType g_RenownClassWarsPool[] =
{
    TFClass_Scout, TFClass_Soldier, TFClass_Pyro, TFClass_DemoMan, TFClass_Heavy, TFClass_Engineer, TFClass_Sniper
};

// This map's class, unknown while Class Wars is off.
TFClassType g_RenownClassWarsClass;
bool g_RenownClassWarsTold[MAXPLAYERS + 1];
float g_RenownClassFixAt[MAXPLAYERS + 1];
bool g_RenownFastHandsApplied[MAXPLAYERS + 1];
// The factor in this life's size (0 = none), and the size it came to.
float g_RenownSizeFactor[MAXPLAYERS + 1];
float g_RenownSizeSet[MAXPLAYERS + 1];

void InitRenownSquadModifiers()
{
    AddCommandListener(Listener_RenownModifierJoinClass, "joinclass");
    InitRenownPlayModifiers();
}

// ---- Clashes -------------------------------------------------------------------
//
// The same groups as modifier-clash.ts in game-data. The API never sends two
// of one group; an answer that does loses the one named here.

int CleanRenownModifierBits(int bits)
{
    int respawn = 1 << view_as<int>(Modifier_InstantRespawn);
    int held = (1 << view_as<int>(Modifier_Hardcore)) | (1 << view_as<int>(Modifier_NoRespawn));
    int clean = bits;
    if ((bits & respawn) != 0 && (bits & held) != 0)
    {
        clean &= ~respawn;
    }
    if ((bits & (1 << view_as<int>(Modifier_ClassWars))) != 0)
    {
        clean &= ~(1 << view_as<int>(Modifier_Randomizer));
    }
    if (clean != bits)
    {
        char dropped[128];
        FormatRenownModifierList(bits & ~clean, dropped, sizeof(dropped));
        LogMessage("Renown leaves out %s: it clashes with another modifier of this window", dropped);
    }
    return clean;
}

// ---- On, off and forgotten -------------------------------------------------------

// From SetRenownModifiers, with the new set in g_RenownModifierBits. It runs
// again for the same set, so everything here can run twice.
void ApplyRenownSquadModifiers()
{
    RollRenownClassWarsClass();
    if (!RenownModifierActive(Modifier_Fog))
    {
        ClearRenownFog();
    }
    ApplyRenownPlayModifiers();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client))
        {
            continue;
        }
        if (!RenownModifierActive(Modifier_BigAndTiny))
        {
            ClearRenownModifierSize(client);
        }
        if (!RenownModifierActive(Modifier_FastHands))
        {
            ClearRenownFastHands(client);
        }
        if (!IsPlayerAlive(client))
        {
            continue;
        }
        if (IsRenownRobotMerc(client))
        {
            QueueRenownMercModifiers(client);
        }
        else if (IsFakeClient(client) && GetClientTeam(client) == RenownRobotTeam())
        {
            QueueRenownRobotModifiers(client);
        }
    }
}

// The plugin unloads in the middle of a map: everyone gets TF2's own back.
// The set itself stays: the run that ends with the plugin still names it.
void ClearRenownSquadModifiers()
{
    int bits = g_RenownModifierBits;
    g_RenownModifierBits = 0;
    ApplyRenownSquadModifiers();
    g_RenownModifierBits = bits;
}

// The map starts or ends. Players and entities are new after it, so nothing is
// put back: a respawn or a refund now would reach the next map.
void ForgetRenownSquadModifiers()
{
    g_RenownClassWarsClass = TFClass_Unknown;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ForgetRenownSquadClient(client);
    }
    ForgetRenownFog();
    ForgetRenownPlayModifiers();
}

void ForgetRenownSquadClient(int client)
{
    g_RenownClassWarsTold[client] = false;
    g_RenownClassFixAt[client] = 0.0;
    g_RenownFastHandsApplied[client] = false;
    g_RenownSizeFactor[client] = 0.0;
    g_RenownSizeSet[client] = 0.0;
    ForgetRenownPlayClient(client);
}

// From OnClientDisconnect: the slot is empty for whoever joins next.
void ResetRenownModifierClient(int client)
{
    g_RenownX10Applied[client] = false;
    KeepRenownExtraCashOfLeaver(client);
    ForgetRenownSquadClient(client);
    ForgetRenownFogClient(client);
    ForgetRenownBoostClient(client);
}

// From EventPlayerSpawn (events_players.inc).
void OnRenownMercModifierSpawn(int client)
{
    // TF2 gives a new life its own size and attributes.
    g_RenownFastHandsApplied[client] = false;
    g_RenownSizeFactor[client] = 0.0;
    OnRenownPlayMercSpawn(client);
    if (g_RenownModifierBits != 0)
    {
        QueueRenownMercModifiers(client);
    }
}

void OnRenownRobotModifierSpawn(int client)
{
    g_RenownSizeFactor[client] = 0.0;
    if (g_RenownModifierBits != 0)
    {
        QueueRenownRobotModifiers(client);
    }
}

void QueueRenownMercModifiers(int client)
{
    if (RenownModifierActive(Modifier_ClassWars) || RenownModifierActive(Modifier_BigAndTiny) || RenownModifierActive(Modifier_FastHands) || RenownModifierActive(Modifier_Fog) || IsRenownPlayModifierOn())
    {
        CreateTimer(RENOWN_MERC_MODIFIER_DELAY, Timer_RenownMercModifiers, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

void QueueRenownRobotModifiers(int client)
{
    if (RenownModifierActive(Modifier_BigAndTiny) || RenownModifierActive(Modifier_Fog))
    {
        CreateTimer(RENOWN_ROBOT_MODIFIER_DELAY, Timer_RenownRobotModifiers, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownMercModifiers(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (!IsRenownRobotMerc(client) || !IsPlayerAlive(client))
    {
        return Plugin_Stop;
    }
    if (FixRenownRolledClass(client) || ApplyRenownPlayModifiersToMerc(client))
    {
        // They just spawned again as the right class, and this runs again.
        return Plugin_Stop;
    }
    if (RenownModifierActive(Modifier_BigAndTiny))
    {
        ApplyRenownModifierSize(client, RENOWN_TINY_MERC_SCALE);
    }
    if (RenownModifierActive(Modifier_FastHands))
    {
        ApplyRenownFastHands(client);
    }
    if (RenownModifierActive(Modifier_Fog))
    {
        ApplyRenownFogToMerc(client);
    }
    return Plugin_Stop;
}

public Action Timer_RenownRobotModifiers(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || !IsClientInGame(client) || !IsFakeClient(client) || !IsPlayerAlive(client) || GetClientTeam(client) != RenownRobotTeam())
    {
        return Plugin_Stop;
    }
    if (RenownModifierActive(Modifier_BigAndTiny) && IsRenownCommonRobot(client))
    {
        ApplyRenownModifierSize(client, RENOWN_BIG_ROBOT_SCALE);
    }
    if (RenownModifierActive(Modifier_Fog))
    {
        ApplyRenownFogToRobot(client);
    }
    return Plugin_Stop;
}

// ---- Crits Only ------------------------------------------------------------------

// The modifiers that change a hit, from OnTakeDamage and for Tanks.
bool ApplyRenownModifierDamage(int victim, int attacker, float &damage, int &damagetype)
{
    bool changed = ApplyRenownGlassCannon(victim, attacker, damage);
    if (ApplyRenownCritsOnly(victim, attacker, damagetype))
    {
        changed = true;
    }
    return changed;
}

// A merc hits a robot or a Tank, with a Sentry Gun too: TF2 names its owner
// as the attacker. Robots do not crit. True when the hit was changed.
bool ApplyRenownCritsOnly(int victim, int attacker, int &damagetype)
{
    if (!RenownModifierActive(Modifier_CritsOnly) || victim == attacker || !IsRenownRobotMerc(attacker) || (damagetype & DMG_CRIT) != 0)
    {
        return false;
    }
    if (victim >= 1 && victim <= MaxClients && (!IsClientInGame(victim) || GetClientTeam(victim) != RenownRobotTeam()))
    {
        return false;
    }
    damagetype |= DMG_CRIT;
    return true;
}

// ---- Instant Respawn ---------------------------------------------------------------

// From a merc's real death (events_players.inc), never a Dead Ringer feign.
void OnRenownModifierMercDeath(int client)
{
    OnRenownRandomizerMercDeath(client);
    if (RenownModifierActive(Modifier_InstantRespawn))
    {
        CreateTimer(RENOWN_INSTANT_RESPAWN_DELAY, Timer_RenownInstantRespawn, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownInstantRespawn(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    // A Gauntlet wave holds respawns by its own rules (gauntlet.inc).
    if (!RenownModifierActive(Modifier_InstantRespawn) || !IsRenownRobotMerc(client) || IsPlayerAlive(client) || IsRenownRedRespawnHoldWanted())
    {
        return Plugin_Stop;
    }
    RoundState state = GameRules_GetRoundState();
    if (state == RoundState_TeamWin || state == RoundState_GameOver)
    {
        return Plugin_Stop;
    }
    TF2_RespawnPlayer(client);
    return Plugin_Stop;
}

// ---- Big and Tiny ------------------------------------------------------------------

// Giants, Sentry Busters and the bots of an objective keep their size.
bool IsRenownCommonRobot(int client)
{
    return !IsRenownGiantRobot(client) && !IsObjectiveBot(client) && !g_DefenderBot[client];
}

bool IsRenownSizeOurs(int client, float current)
{
    return g_RenownSizeSet[client] > 0.0 && FloatAbs(current - g_RenownSizeSet[client]) < 0.005;
}

void ApplyRenownModifierSize(int client, float factor)
{
    if (g_RenownSizeFactor[client] > 0.0 || !HasEntProp(client, Prop_Send, "m_flModelScale"))
    {
        return;
    }
    float current = GetEntPropFloat(client, Prop_Send, "m_flModelScale");
    g_RenownSizeFactor[client] = factor;
    if (IsRenownSizeOurs(client, current))
    {
        // TF2 kept the size over the respawn: it is not applied twice.
        return;
    }
    SetRenownModelScale(client, current * factor);
    g_RenownSizeSet[client] = current * factor;
}

void ClearRenownModifierSize(int client)
{
    float factor = g_RenownSizeFactor[client];
    float size = g_RenownSizeSet[client];
    if (factor > 0.0 && size > 0.0 && HasEntProp(client, Prop_Send, "m_flModelScale"))
    {
        SetRenownModelScale(client, GetEntPropFloat(client, Prop_Send, "m_flModelScale") / factor);
        // A merc grows back, maybe under a low ceiling.
        if (factor < 1.0 && IsPlayerAlive(client) && IsRenownRobotInWall(client))
        {
            FreeRenownRobotFromWall(client);
        }
    }
    g_RenownSizeFactor[client] = 0.0;
    g_RenownSizeSet[client] = 0.0;
}

// The input, not the netprop alone: it also sizes the collision hull.
void SetRenownModelScale(int client, float scale)
{
    char text[32];
    FormatEx(text, sizeof(text), "%.3f 0", scale);
    SetVariantString(text);
    AcceptEntityInput(client, "SetModelScale");
}

// ---- Fast Hands --------------------------------------------------------------------

void ApplyRenownFastHands(int client)
{
#if defined _tf2attributes_included
    if (g_RenownFastHandsApplied[client] || !LibraryExists("tf2attributes"))
    {
        return;
    }
    // On the merc, so every weapon they carry reloads faster.
    TF2Attrib_SetByDefIndex(client, RENOWN_ATTRIBUTE_MOVE_SPEED, RENOWN_FAST_HANDS_SPEED);
    TF2Attrib_SetByDefIndex(client, RENOWN_ATTRIBUTE_RELOAD_TIME, RENOWN_FAST_HANDS_RELOAD);
    TF2Attrib_ClearCache(client);
    g_RenownFastHandsApplied[client] = true;
    RefreshRenownMoveSpeed(client);
#endif
}

// From a resupply locker, for the same reason as RestoreRenownX10Loadout.
void RestoreRenownFastHands(int client)
{
#if defined _tf2attributes_included
    if (g_RenownFastHandsApplied[client] && LibraryExists("tf2attributes") && TF2Attrib_GetByDefIndex(client, RENOWN_ATTRIBUTE_MOVE_SPEED) == Address_Null)
    {
        g_RenownFastHandsApplied[client] = false;
        QueueRenownMercModifiers(client);
    }
#endif
}

void ClearRenownFastHands(int client)
{
    if (!g_RenownFastHandsApplied[client])
    {
        return;
    }
    g_RenownFastHandsApplied[client] = false;
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes"))
    {
        return;
    }
    TF2Attrib_RemoveByDefIndex(client, RENOWN_ATTRIBUTE_MOVE_SPEED);
    TF2Attrib_RemoveByDefIndex(client, RENOWN_ATTRIBUTE_RELOAD_TIME);
    TF2Attrib_ClearCache(client);
    RefreshRenownMoveSpeed(client);
#endif
}

#if defined _tf2attributes_included
// TF2 works the speed out again when a speed condition comes and goes.
void RefreshRenownMoveSpeed(int client)
{
    if (IsPlayerAlive(client) && !TF2_IsPlayerInCondition(client, TFCond_SpeedBuffAlly))
    {
        TF2_AddCondition(client, TFCond_SpeedBuffAlly, 0.001);
    }
}
#endif

// ---- Class Wars --------------------------------------------------------------------

// One roll for the map: another answer for the same map keeps the class.
void RollRenownClassWarsClass()
{
    if (!RenownModifierActive(Modifier_ClassWars))
    {
        g_RenownClassWarsClass = TFClass_Unknown;
        return;
    }
    if (g_RenownClassWarsClass != TFClass_Unknown)
    {
        return;
    }
    g_RenownClassWarsClass = g_RenownClassWarsPool[GetRandomInt(0, sizeof(g_RenownClassWarsPool) - 1)];
    LogMessage("Renown Class Wars on %s: the squad plays %s", g_CurrentMap, g_RenownClassLabels[view_as<int>(g_RenownClassWarsClass)]);
}

// True when the merc held another class and was spawned again as the rolled
// one.
bool FixRenownRolledClass(int client)
{
    TFClassType wanted = g_RenownClassWarsClass;
    if (wanted == TFClass_Unknown)
    {
        return false;
    }
    if (!g_RenownClassWarsTold[client])
    {
        g_RenownClassWarsTold[client] = true;
        RenownChat(client, "Class Wars: the whole squad plays {value}%s{reset}", g_RenownClassLabels[view_as<int>(wanted)]);
    }
    if (TF2_GetPlayerClass(client) == wanted || GetGameTime() < g_RenownClassFixAt[client])
    {
        return false;
    }
    g_RenownClassFixAt[client] = GetGameTime() + RENOWN_CLASS_FIX_SECONDS;
    TF2_SetPlayerClass(client, wanted, false, true);
    TF2_RespawnPlayer(client);
    return true;
}

public Action Listener_RenownModifierJoinClass(int client, const char[] command, int argc)
{
    // Someone still picking a team or a first class gets through: TF2 needs
    // that to spawn them, and the spawn puts them on the rolled class.
    if (!IsRenownRobotMerc(client) || TF2_GetPlayerClass(client) == TFClass_Unknown)
    {
        return Plugin_Continue;
    }
    if (HoldRenownRandomizerClass(client))
    {
        return Plugin_Handled;
    }
    TFClassType wanted = g_RenownClassWarsClass;
    if (wanted == TFClass_Unknown)
    {
        return Plugin_Continue;
    }
    char asked[32];
    GetCmdArg(1, asked, sizeof(asked));
    if (StrEqual(asked, g_RenownJoinClassNames[view_as<int>(wanted)], false))
    {
        return Plugin_Continue;
    }
    RenownChat(client, "Class Wars: the whole squad plays {value}%s{reset}", g_RenownClassLabels[view_as<int>(wanted)]);
    if (TF2_GetPlayerClass(client) != wanted)
    {
        FakeClientCommandEx(client, "joinclass %s", g_RenownJoinClassNames[view_as<int>(wanted)]);
    }
    return Plugin_Handled;
}
