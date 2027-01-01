#if defined _RENOWN_EVENTS_PLAYERS_INCLUDED
    #endinput
#endif
#define _RENOWN_EVENTS_PLAYERS_INCLUDED

// Game events: spawns, greetings, deaths, damage, healing and credits.
// Included from events.inc.

void EventPlayerSpawn(Event event)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return;
    }
    g_LastDamageTime[client] = GetGameTime();
    if (IsFakeClient(client) && !IsRenownPlayer(client) && GetClientTeam(client) == RenownRobotTeam())
    {
        HandleExistingBotSpawn(client);
        OnRenownRobotModifierSpawn(client);
        CountRenownRobotSpawn(client);
    }
    else if (IsRenownPlayer(client))
    {
        // Joined after the run's first wave began (sync.inc).
        if (g_RunWaveStarted)
        {
            SyncRenownRunStart(client);
        }
        // One who left while down stays down (no_respawn_leavers.inc).
        OnRenownLeaverSpawn(client);
        // Expedition and queue runs ready the merc (auto_ready.inc).
        QueueRenownAutoReady(client);
        if (g_RespawnAtGrave[client] && IsRenownReviveMarkerFull(FindReviveMarkerForOwner(client)))
        {
            // A teammate got them back up, by hand or with a Medi Gun: they
            // stay where TF2 puts them.
            g_RespawnAtGrave[client] = false;
        }
        if (g_Mode == Mode_Expedition && g_RespawnAtGrave[client])
        {
            CreateTimer(0.05, Timer_TeleportSpawnToGrave, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
        }
        // A random spot, in Expeditions and the Gauntlet (merc_spawns.inc).
        OnRenownMercSpawnPlaced(client);
        OnRenownHaulSpawn(client);
        QueueRenownX10Loadout(client);
        OnRenownMercModifierSpawn(client);
        ApplyEnemyHealthVision(client);
        QueueRenownWeaponImprintApplication(client);
        QueueRenownSpellBook(client);
        QueueRenownGreeting(client);
        QueueRenownPlaylistNotice(client);
        QueueRenownAotSideNotice(client);
        // Blitz: if TF2 reset the mission to wave 1 while the server sat
        // empty, move it back to the playlist's start wave.
        TryRenownPlaylistStartWaveJump();
    }
}

#define RENOWN_GREETING_DELAY 4.0

// Keyed by user ID, which survives a map change but not a reconnect, so the
// greeting comes once per connection.
int g_RenownGreetedUserId[MAXPLAYERS + 1];
int g_RenownGreetPendingUserId[MAXPLAYERS + 1];

void QueueRenownGreeting(int client)
{
    if (!IsRenownPlayer(client) || GetClientTeam(client) < view_as<int>(TFTeam_Red))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_RenownGreetedUserId[client] == userId || g_RenownGreetPendingUserId[client] == userId)
    {
        return;
    }
    g_RenownGreetPendingUserId[client] = userId;
    CreateTimer(RENOWN_GREETING_DELAY, Timer_RenownGreeting, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownGreeting(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || client > MaxClients || g_RenownGreetPendingUserId[client] != userId)
    {
        return Plugin_Stop;
    }
    g_RenownGreetPendingUserId[client] = 0;
    if (!IsRenownPlayer(client))
    {
        return Plugin_Stop;
    }
    g_RenownGreetedUserId[client] = userId;
    RenownChat(client, "Your career carries over: {cmd}!renown{reset} for the menu");
    // One line at a time: the next advert waits a minute.
    HoldRenownAdverts();
    return Plugin_Stop;
}

void EventPlayerDeath(Event event)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = ResolveEventClient(event, "attacker");
    if (victim < 1 || victim > MaxClients)
    {
        return;
    }

    HandleObjectiveBotKill(attacker, event);
    int deathFlags = event.GetInt("death_flags");
    ApplyRenownBloodlustKill(attacker, victim, deathFlags);
    // XP for the kill and the assist (play_xp.inc). A feign is no kill.
    if ((deathFlags & RENOWN_DEATHFLAG_DEADRINGER) == 0)
    {
        OnRenownPlayXpDeath(event, victim, attacker);
    }
    if (IsThreatClient(victim))
    {
        RenownTier tier = GetThreatTier(victim);
        if (IsRenownPlayer(attacker))
        {
            AddStat(attacker, Stat_Kills, 1);
            AddStat(attacker, Stat_RobotsKilled, 1);
            // A giant is the mission's own giant (TF2's mini-boss), not a
            // robot that rolled a high grade.
            if (IsRenownGiantRobot(victim))
            {
                AddStat(attacker, Stat_GiantsKilled, 1);
            }
        }
        int assister = ResolveEventClient(event, "assister");
        if (IsRenownPlayer(assister) && assister != attacker)
        {
            AddStat(assister, Stat_Assists, 1);
        }
        // Crits, sentries, Medic robots and bomb carriers (mvm_stats.inc).
        CountRenownMvmRobotKill(attacker, victim, event);
        PayRenownRareKill(victim, tier, attacker, assister);
        // Gauntlet perks that feed on kills (gauntlet_combat.inc).
        OnRenownGauntletRobotKilled(attacker, victim);
        DropBotLoot(victim, tier);
        RollRenownBarDrops(victim, attacker);
        OnRenownChargedRobotDeath(victim, tier);
        g_BotTier[victim] = -1;
        return;
    }

    // Put down again after leaving while down: that death was counted.
    if (IsRenownPlayer(victim) && !IsRenownLeaverGoingDown())
    {
        OnRenownHaulDeath(victim, deathFlags);
        if ((deathFlags & RENOWN_DEATHFLAG_DEADRINGER) == 0)
        {
            AddStat(victim, Stat_Deaths, 1);
            // No flawless victory for this run (mvm_stats.inc).
            OnRenownMvmMercDeath();
            OnRenownMercSpawnDeath(victim);
            OnRenownModifierMercDeath(victim);
        }
        if (RenownModifierActive(Modifier_Hardcore))
        {
            // No grave and no revive marker: the merc is out until the wave
            // ends. A Dead Ringer feign is not a death.
            g_RespawnAtGrave[victim] = false;
            if ((deathFlags & RENOWN_DEATHFLAG_DEADRINGER) == 0)
            {
                OnRenownHardcoreDeath(victim);
            }
        }
        else
        {
            // A feign leaves no spot: the Spy still stands, and a later class
            // or loadout change at the base must stay at the base.
            if (g_Mode == Mode_Expedition && (deathFlags & RENOWN_DEATHFLAG_DEADRINGER) == 0)
            {
                GetClientAbsOrigin(victim, g_GraveOrigins[victim]);
                g_GraveOrigins[victim][2] += 8.0;
                // Coming back where you fell: always in endless survival,
                // else the Field Respawn modifier (revives_tick.inc).
                g_RespawnAtGrave[victim] = IsRenownFieldRespawnOn();
            }
            CreateTimer(0.2, Timer_EnsureReviveMarker, GetClientUserId(victim), TIMER_FLAG_NO_MAPCHANGE);
            // No Respawns and Gauntlet waves: the grave is the only way back,
            // unless a Gauntlet Phoenix stands the merc up.
            if ((deathFlags & RENOWN_DEATHFLAG_DEADRINGER) == 0)
            {
                OnRenownGauntletMercDown(victim);
                OnRenownNoRespawnDeath(victim);
            }
        }
    }
    if (IsObjectiveBot(victim))
    {
        HandleObjectiveBotDeath(victim);
    }
}

void EventPlayerHurt(Event event)
{
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = ResolveEventClient(event, "attacker");
    int damage = event.GetInt("damageamount", event.GetInt("damage", 0));
    if (damage < 1)
    {
        damage = 1;
    }
    if (IsThreatClient(victim) && IsRenownPlayer(attacker))
    {
        AddStat(attacker, Stat_Damage, damage);
        if (GetThreatTier(victim) >= Tier_Megacharged)
        {
            AddStat(attacker, Stat_BossDamage, damage);
        }
    }
    if (IsRenownPlayer(victim))
    {
        AddStat(victim, Stat_DamageTaken, damage);
        g_LastDamageTime[victim] = GetGameTime();
    }
}

void EventPlayerHealed(Event event)
{
    int healer = ResolveEventClient(event, "healer");
    int amount = event.GetInt("amount", 0);
    if (amount > 0)
    {
        AddStat(healer, Stat_Healing, amount);
        // building_healed names no patient, so this is player_healed only.
        CountRenownMvmHealingReceived(ResolveEventClient(event, "patient"), amount);
    }
}

void EventMvmPickupCurrency(Event event)
{
    int picker = ResolveEventClient(event, "player");
    int currency = event.GetInt("currency", 0);
    // x10: the cash, never the XP below.
    ApplyRenownX10Cash(currency);
    AwardRenownCredits(picker, currency);
}

// Credits a player picked up, or earned another way, become XP the same way.
void AwardRenownCredits(int picker, int currency)
{
    if (!IsRenownPlayer(picker) || currency <= 0)
    {
        return;
    }

    // The picker gets the credits as XP. Living teammates get 10% of it as XP
    // too (AddTeamSupportXp); the creditsCollected stat stays the picker's.
    AddStat(picker, Stat_CreditsCollected, currency);
    // Before the XP, so the XP hint already shows the new haul.
    RenownTrace("credits", "client=%d credits=%d", picker, currency);
    AddRenownHaul(picker, currency);
    AddPlayerXp(picker, currency);
    // Gauntlet's Scrap Collector (gauntlet_combat.inc).
    PayRenownGauntletScrap(picker, currency);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (client == picker || !IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != GetClientTeam(picker))
        {
            continue;
        }
        AddTeamSupportXp(client, currency);
    }
}
