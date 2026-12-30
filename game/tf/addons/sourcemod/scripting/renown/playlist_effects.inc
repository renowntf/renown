#if defined _RENOWN_PLAYLIST_EFFECTS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_EFFECTS_INCLUDED

// Playlists: modifier effects in a run (Glass Cannon, Charge Surge,
// Bloodlust, Hardcore) and the XP multiplier.
// Included from playlist.inc.

// Glass Cannon. Called from OnTakeDamage for players and tanks. Returns true
// when the damage was changed.
bool ApplyRenownGlassCannon(int victim, int attacker, float &damage)
{
    if (!RenownModifierActive(Modifier_GlassCannon) || victim == attacker || attacker < 1 || attacker > MaxClients || !IsClientInGame(attacker))
    {
        return false;
    }
    bool attackerIsMerc = IsRenownPlayer(attacker) && GetClientTeam(attacker) == RenownMercTeam();
    if (attackerIsMerc)
    {
        // Robots and tanks.
        bool robot = victim > MaxClients || (IsClientInGame(victim) && GetClientTeam(victim) == RenownRobotTeam());
        if (robot)
        {
            damage *= RENOWN_GLASS_CANNON_SCALE;
            return true;
        }
        return false;
    }
    if (victim >= 1 && victim <= MaxClients && IsRenownPlayer(victim) && GetClientTeam(attacker) == RenownRobotTeam())
    {
        damage *= RENOWN_GLASS_CANNON_SCALE;
        return true;
    }
    return false;
}

public Action OnRenownTankTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    bool changed = ApplyRenownModifierDamage(victim, attacker, damage, damagetype);
    // Gauntlet perks hit Tanks too (gauntlet_combat.inc).
    if (ApplyRenownGauntletDamage(victim, attacker, damage))
    {
        changed = true;
    }
    return changed ? Plugin_Changed : Plugin_Continue;
}

void HandleRenownPlaylistEntityCreated(int entity, const char[] classname)
{
    if (entity > MaxClients && StrEqual(classname, "tank_boss", false))
    {
        SDKHook(entity, SDKHook_OnTakeDamage, OnRenownTankTakeDamage);
        CountRenownTankSpawn();
    }
    // Plain Expeditions have no Tanks (exp_tanks.inc).
    HandleRenownExpeditionTankCreated(entity, classname);
}

// Charge Surge (id elite_surge): called with the rolled charge class of every
// robot that can be charged. Every roll goes one class up, stock included,
// Chaos at most.
RenownTier ApplyRenownEliteSurge(RenownTier tier)
{
    if (!RenownModifierActive(Modifier_EliteSurge))
    {
        return tier;
    }
    return RaiseRenownCharge(tier, RENOWN_ELITE_SURGE_GRADES);
}

int GetRenownClientMaxHealth(int client)
{
    // The player resource includes max-health upgrades and attributes.
    int resource = GetPlayerResourceEntity();
    if (resource > 0 && IsValidEntity(resource) && HasEntProp(resource, Prop_Send, "m_iMaxHealth"))
    {
        int maxHealth = GetEntProp(resource, Prop_Send, "m_iMaxHealth", _, client);
        if (maxHealth > 0)
        {
            return maxHealth;
        }
    }
    if (HasEntProp(client, Prop_Data, "m_iMaxHealth"))
    {
        return GetEntProp(client, Prop_Data, "m_iMaxHealth");
    }
    return 0;
}

// Bloodlust: a merc who destroys a robot gets 40 health, up to their max.
void ApplyRenownBloodlustKill(int attacker, int victim, int deathFlags)
{
    if (!RenownModifierActive(Modifier_Bloodlust) || (deathFlags & RENOWN_DEATHFLAG_DEADRINGER) != 0)
    {
        return;
    }
    if (victim < 1 || victim > MaxClients || !IsClientInGame(victim) || !IsFakeClient(victim) || GetClientTeam(victim) != RenownRobotTeam())
    {
        return;
    }
    if (!IsRenownPlayer(attacker) || !IsPlayerAlive(attacker) || GetClientTeam(attacker) != RenownMercTeam())
    {
        return;
    }
    int health = GetClientHealth(attacker);
    int maxHealth = GetRenownClientMaxHealth(attacker);
    if (maxHealth <= 0 || health >= maxHealth)
    {
        return;
    }
    int healed = health + RENOWN_BLOODLUST_HEAL;
    SetEntityHealth(attacker, healed > maxHealth ? maxHealth : healed);
}

// Hardcore: no grave revives, and a merc who goes down during a wave stays
// down until it ends. TF2 respawns players by the team respawn wave time, so
// RED's is held very high while a wave runs and put back when it ends. No
// Respawns holds it the same way for the whole run, and a Gauntlet for each
// wave, with the grave revives on.
bool IsRenownHardcoreRespawnLockSupported()
{
    if (!g_HardcoreRespawnPropChecked)
    {
        g_HardcoreRespawnPropChecked = true;
        g_HardcoreRespawnPropOk = FindSendPropInfo("CTFGameRulesProxy", "m_TeamRespawnWaveTimes") != -1;
        if (!g_HardcoreRespawnPropOk)
        {
            LogError("Renown cannot find m_TeamRespawnWaveTimes; Hardcore will remove revives but cannot hold respawns until the wave ends");
        }
    }
    return g_HardcoreRespawnPropOk && FindEntityByClassname(-1, "tf_gamerules") != -1;
}

void OnRenownHardcoreDeath(int client)
{
    if (!RenownModifierActive(Modifier_Hardcore) || !HoldRenownRedRespawns())
    {
        return;
    }
    PrintHintText(client, IsRenownOneWaveRun() ? "Hardcore: no revives\nYou are back once these robots are down" : "Hardcore: no revives\nYou are back when this wave ends");
}

// Holds RED's respawns: Hardcore while a wave runs, No Respawns for the
// whole run (playlist_no_respawn.inc). False when it could not be held.
bool HoldRenownRedRespawns()
{
    if (!IsRenownRedRespawnHoldWanted() || !IsRenownHardcoreRespawnLockSupported())
    {
        return false;
    }
    if (!g_HardcoreLockActive)
    {
        g_HardcoreSavedRespawnTime = GameRules_GetPropFloat("m_TeamRespawnWaveTimes", RenownMercTeam());
        g_HardcoreLockActive = true;
    }
    GameRules_SetPropFloat("m_TeamRespawnWaveTimes", RENOWN_HARDCORE_RESPAWN_LOCK, RenownMercTeam(), true);
    return true;
}

// Hardcore holds the respawns until the wave ends, No Respawns for the
// whole run, a Gauntlet for each of its waves (gauntlet.inc).
bool IsRenownRedRespawnHoldWanted()
{
    return (RenownModifierActive(Modifier_Hardcore) && IsRenownMvmWaveRunning()) || (RenownModifierActive(Modifier_NoRespawn) && g_RunActive) || IsRenownGauntletWaveLive();
}

// Runs every RENOWN_HEALTH_TICK. TF2 resets the respawn time on its own at
// some wave events, so the lock is put back if anything changed it.
void TickRenownHardcoreLock()
{
    // Mercs who left while down and are back (no_respawn_leavers.inc).
    TickRenownLeavers();
    if (!g_HardcoreLockActive)
    {
        return;
    }
    if (!IsRenownRedRespawnHoldWanted())
    {
        ReleaseRenownHardcoreLock(true);
        return;
    }
    if (FindEntityByClassname(-1, "tf_gamerules") == -1)
    {
        return;
    }
    if (GameRules_GetPropFloat("m_TeamRespawnWaveTimes", RenownMercTeam()) < RENOWN_HARDCORE_RESPAWN_LOCK - 1.0)
    {
        GameRules_SetPropFloat("m_TeamRespawnWaveTimes", RENOWN_HARDCORE_RESPAWN_LOCK, RenownMercTeam(), true);
    }
}

void ReleaseRenownHardcoreLock(bool respawnDowned)
{
    if (!respawnDowned)
    {
        // TF2 brings everyone back itself, whoever left while down too.
        ForgetRenownLeavers();
    }
    if (!g_HardcoreLockActive)
    {
        return;
    }
    if (respawnDowned && RenownModifierActive(Modifier_NoRespawn) && g_RunActive)
    {
        // No Respawns: a cleared wave brings nobody back. Only a revive does.
        return;
    }
    g_HardcoreLockActive = false;
    if (FindEntityByClassname(-1, "tf_gamerules") != -1)
    {
        GameRules_SetPropFloat("m_TeamRespawnWaveTimes", g_HardcoreSavedRespawnTime, RenownMercTeam(), true);
    }
    if (respawnDowned)
    {
        CreateTimer(0.5, Timer_RespawnRenownHardcoreDowned, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RespawnRenownHardcoreDowned(Handle timer, any serial)
{
    if (serial != g_PlaylistSerial)
    {
        return Plugin_Stop;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam() && !IsPlayerAlive(client))
        {
            TF2_RespawnPlayer(client);
        }
    }
    return Plugin_Stop;
}

void RemoveRenownReviveMarkersForHardcore()
{
    int marker = -1;
    while ((marker = FindEntityByClassname(marker, "entity_revive_marker")) != -1)
    {
        AcceptEntityInput(marker, "Kill");
    }
}

public void Frame_KillRenownReviveMarker(any reference)
{
    int marker = EntRefToEntIndex(reference);
    if (marker != INVALID_ENT_REFERENCE && IsValidEntity(marker))
    {
        AcceptEntityInput(marker, "Kill");
    }
}

// Credit XP: the playlist multiplier (which already includes double_xp) is
// added as its own bonus on top of the credits. The weekly 2x bank and Credit
// Surge are each based on the raw credits too, so nothing is multiplied twice.
// The part of an XP that is over waits for the merc's next credits.
int GetRenownPlaylistXpBonus(int client, int credits)
{
    float multiplier = g_RenownPlaylistXpMultiplier;
    if (credits <= 0 || multiplier == 1.0)
    {
        return 0;
    }
    int parts = g_RenownPlaylistBonusParts[client] + credits * RoundToNearest((multiplier - 1.0) * 1000.0);
    g_RenownPlaylistBonusParts[client] = parts % 1000;
    return parts / 1000;
}

int ApplyRenownPlaylistXpMultiplier(int xp)
{
    if (xp <= 0 || g_RenownPlaylistXpMultiplier == 1.0)
    {
        return xp;
    }
    float scaled = float(xp) * g_RenownPlaylistXpMultiplier;
    return scaled >= 2147483520.0 ? 2147483647 : RoundToFloor(scaled);
}
