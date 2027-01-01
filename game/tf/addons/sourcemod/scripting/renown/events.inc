#if defined _RENOWN_EVENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EVENTS_INCLUDED

void HandleRenownGameEvent(Event event, const char[] name)
{
    // The last wave's clear, in case the mission complete event came first:
    // weapon mastery and the run's end read who completed the run.
    if (StrEqual(name, "mvm_mission_complete", false))
    {
        SettleRenownWaveCredit(g_Wave);
    }
    // The robot log reads the same events, before the stats below count them.
    HandleRenownRobotEvent(event, name);
    if (StrEqual(name, "player_spawn", false))
    {
        EventPlayerSpawn(event);
        return;
    }
    if (StrEqual(name, "player_death", false))
    {
        EventPlayerDeath(event);
        return;
    }
    if (StrEqual(name, "player_hurt", false))
    {
        EventPlayerHurt(event);
        return;
    }
    if (StrEqual(name, "player_healed", false) || StrEqual(name, "building_healed", false))
    {
        EventPlayerHealed(event);
        return;
    }
    if (StrEqual(name, "mvm_pickup_currency", false))
    {
        EventMvmPickupCurrency(event);
        return;
    }
    if (StrEqual(name, "mvm_sniper_headshot_currency", false))
    {
        // This event has "userid", not "player" (resource/modevents.res).
        AddStat(ResolveEventClient(event, "userid"), Stat_Headshots, 1);
        return;
    }
    // No stat for mvm_kill_robot_delivering_bomb and mvm_bomb_carrier_killed:
    // the same robot's player_death counts it (#461).
    if (StrEqual(name, "object_destroyed", false))
    {
        // "userid" is the building's owner, who destroyed nothing (#461).
        AddStat(ResolveEventClient(event, "attacker"), Stat_BuildingsDestroyed, 1);
        return;
    }
    if (StrEqual(name, "player_builtobject", false) || StrEqual(name, "object_spawned", false))
    {
        int client = ResolveEventClient(event, "userid");
        if (client == -1) client = ResolveEventClient(event, "builderid");
        AddStat(client, Stat_BuildingsBuilt, 1);
        return;
    }
    if (StrEqual(name, "teamplay_point_captured", false))
    {
        AddRenownCapperStats(event);
        return;
    }
    if (StrEqual(name, "ctf_flag_captured", false))
    {
        int client = ResolveEventClient(event, "capper");
        if (client == -1) client = ResolveEventClient(event, "player");
        AddStat(client, Stat_Captures, 1);
        return;
    }
    if (StrEqual(name, "mvm_wave_complete", false))
    {
        // An advanced mission fires both events for one clear, in the same
        // tick: clear the wave once (#183).
        static int clearedTick = -1;
        if (clearedTick == GetGameTickCount())
        {
            return;
        }
        clearedTick = GetGameTickCount();
        EventMvmWaveComplete();
        return;
    }
    if (StrEqual(name, "mvm_begin_wave", false))
    {
        EventMvmBeginWave(event);
        return;
    }
    if (StrEqual(name, "mvm_mission_complete", false))
    {
        FinishRenownRun(true);
        OnRenownPlaylistRunEnded();
        return;
    }
    if (StrEqual(name, "mvm_wave_failed", false))
    {
        // Saving the upgrades before a lost wave starts again (lost_wave.inc):
        // the restart that counts comes right after.
        if (IsRenownLostWaveSaving())
        {
            return;
        }
        // Before the round starts and TF2 sets the cash (extra_cash.inc).
        OnRenownExtraCashReset(g_LiveWaveRunning);
        // The mercs were told why already (run_outcome.inc).
        bool told = g_RenownWaveLossTold;
        g_RenownWaveLossTold = false;
        OnRenownHaulWaveLost();
        OnRenownGauntletWaveLost();
        // A restart vote ends no round, so the Raid's own round end does not
        // stop it (run_objective.inc). It starts again with the next wave.
        StopRenownRaid();
        EndRenownWaveCounts("lost");
        // A restart vote sends no round end (sidequest.inc), and the side
        // quest's clock would go on to a win in the setup.
        CancelSideQuest("the wave starts again");
        // TF2 sends this at the round restart after every reset of the
        // mission (a new run's reload in modes.inc, a popfile load, a jump to
        // a wave, a mission vote), not only after a lost wave. With no wave
        // being played nothing was lost, and the run must not end.
        // The mission is over (mission_end.inc): TF2's round reset after
        // the last wave must not start anything again.
        if (IsRenownMissionOver())
        {
            RenownTrace("mission_over_fail_event", "wave=%d", g_Wave);
            RemoveRenownRobotMarkers();
            ReleaseRenownHardcoreLock(false);
            OnRenownLiveWaveRestarted();
            return;
        }
        if (!g_LiveWaveRunning)
        {
            RenownTrace("mission_reset_fail_event", "wave=%d reset=%d", g_Wave, IsRenownMvmResetPending());
            RemoveRenownRobotMarkers();
            ReleaseRenownHardcoreLock(false);
            OnRenownBossesMissionReset();
            OnRenownTimerMissionReset();
            OnRenownRandomizerMissionReset();
            return;
        }
        RenownTrace("wave_fail", "wave=%d", g_Wave);
        // Waves lost, for every merc on the team (mvm_stats.inc).
        CountRenownMvmWaveLost();
        // Nobody clears a lost wave; its retry is credited from its own start.
        CloseRenownWaveCredit();
        DropRenownRunPlayWave();
        g_RollingWaveClearedAt = 0.0;
        // TF2 restarts the round next; the marker must not be there for it.
        RemoveRenownRobotMarkers();
        // TF2 respawns everyone when it resets the wave.
        ReleaseRenownHardcoreLock(false);
        OnRenownBossesWaveFailed();
        // A lost wave never ends the run (renowntf/renown#239), as in TF2's
        // own MvM: the wave starts again with everyone back and the squad
        // stays, in every mode with waves. A Mission, Attack on Teufort, a
        // plain Expedition's batch, a Raid or an Escort (the objective starts
        // again with the wave, mission_end.inc), a Gauntlet wipe (it spends a
        // Spare Part while there is one, gauntlet.inc) alike. No end screen,
        // no crew hand-off, no map change: the mercs just play the wave again.
        bool objective = RetryRenownMissionOnWave(!told);
        if (!IsRenownRunLost())
        {
            OnRenownLiveWaveRestarted();
            if (g_Mode == Mode_Expedition)
            {
                RenownTrace("expedition_wave_retry", "wave=%d", g_Wave);
                if (told || objective || IsRenownGauntletRun())
                {
                    return;
                }
                if (IsRenownOneWaveRun())
                {
                    RenownChatAll("Everyone went down. The fight goes on");
                }
                else
                {
                    RenownChatAll("Robots took the wave, it starts again");
                }
                return;
            }
            RenownTrace("mission_wave_retry", "wave=%d", g_Wave);
            // A timed run goes on without the lost try; a reset ends it.
            OnRenownTimerWaveFailed();
            if (!told)
            {
                RenownChatAll("Robots took wave {value}%d{reset}, it restarts. The run goes on", g_Wave);
            }
            return;
        }
        // Only a Gauntlet whose whole squad left (gauntlet_squad.inc) is over:
        // the playlist moves on.
        OnRenownLiveWaveFailed();
        FinishRenownRun(false);
        OnRenownObjectiveRunEnded();
        return;
    }
    if (StrEqual(name, "mvm_bomb_reset_by_player", false) || StrEqual(name, "mvm_bomb_deploy_reset_by_player", false))
    {
        int client = ResolveEventClient(event, "player");
        AddStat(client, Stat_BombResets, 1);
        return;
    }
    // mvm_tank_destroyed_by_players and mvm_sentrybuster_killed name no
    // player, so the Tank and Sentry Buster stats are counted by the robot
    // log, which knows who hit them (robots.inc).
    if (StrEqual(name, "revive_player_complete", false))
    {
        int helper = event.GetInt("entindex", 0);
        if (helper < 1 || helper > MaxClients || !IsClientInGame(helper))
        {
            helper = ResolveEventClient(event, "userid");
        }
        NoteRenownReviveCredit(helper);
        AddStat(helper, Stat_Revives, 1);
        return;
    }
}

#include "renown/events_players.inc"

#include "renown/events_waves.inc"

// TF2 events name a player by userid in some fields ("userid", "attacker",
// "assister", "healer") and by entity index in others ("player", "capper").
// Trying one and then the other credits the wrong player whenever a userid
// and an index are the same number, which is the rule on a server that just
// started: mvm_pickup_currency's "player" is an index, and the old
// userid-first lookup gave a merc's credits, and the XP for them, to
// whichever bot held that userid (found by the self-test: 43 pickups, none
// counted).
bool IsEventFieldEntityIndex(const char[] field)
{
    return StrEqual(field, "player", false) || StrEqual(field, "capper", false) || StrEqual(field, "blocker", false) || StrEqual(field, "entindex", false);
}

// A point's capture for everyone who stood on it. TF2 names no single player
// in teamplay_point_captured: "cappers" holds one character for each, whose
// code is the player's index, as contracts_match.inc reads it.
void AddRenownCapperStats(Event event)
{
    char cappers[MAXPLAYERS + 1];
    event.GetString("cappers", cappers, sizeof(cappers));
    for (int index = 0; cappers[index] != '\0'; index++)
    {
        AddStat(cappers[index], Stat_Captures, 1);
    }
}

int ResolveEventClient(Event event, const char[] field)
{
    int raw = event.GetInt(field, 0);
    int client = IsEventFieldEntityIndex(field) ? raw : GetClientOfUserId(raw);
    if (client >= 1 && client <= MaxClients && IsClientInGame(client))
    {
        return client;
    }
    return -1;
}

void ApplyEnemyHealthVision(int client)
{
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes"))
    {
        return;
    }
    for (int slot = 0; slot < 3; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon > MaxClients && IsValidEntity(weapon))
        {
            // Use the schema definition index; the human-readable description
            // is not a valid TF2Attributes lookup name.
            TF2Attrib_SetByDefIndex(weapon, RENOWN_ENEMY_HEALTH_ATTRIBUTE, 1.0);
        }
    }
#endif
}
