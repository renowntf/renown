#if defined _RENOWN_INVASION_WAVES_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_WAVES_INCLUDED

// Invasion turns MvM's wave results around:
//
//   the bomb goes off     the wave is WON: Renown clears it the way a RED
//                         clear is cleared in a Mission, pays the robots and
//                         jumps to the next wave (stock MvM would fail and
//                         reset it). The last wave's bomb wins the mission.
//   RED clears the wave   the wave is LOST: it starts again, as MvM retries
//                         a failed defence. 3 lost in a row end the run.
//
// The bomb going off is the map's BLU game_round_win, dropped by
// invasion_inputs.inc. TF2's mvm_wave_complete and mvm_mission_complete are
// RED's clears here; its mvm_wave_failed only follows Renown's own jumps.

#define RENOWN_INVASION_LOSS_LIMIT 3
// Seconds the hatch explosion plays before the next wave is set up.
#define RENOWN_INVASION_WIN_DELAY 5.0
#define RENOWN_INVASION_LOSS_DELAY 4.0

int g_RenownInvasionLossStreak;
// The wave this map already settled, so a second signal for it is ignored.
int g_RenownInvasionSettledWave;
bool g_RenownInvasionVictoryOrdered;
// Who carried the bomb in, from ctf_flag_captured; 0 for an AI robot.
int g_RenownInvasionDeployer;

void ResetRenownInvasionWaves()
{
    g_RenownInvasionLossStreak = 0;
    g_RenownInvasionSettledWave = 0;
    g_RenownInvasionVictoryOrdered = false;
    g_RenownInvasionDeployer = 0;
}

// Renown's event dispatcher asks here first. True when Invasion has dealt
// with the event and the Mission rules must not see it.
bool HandleRenownInvasionWaveEvent(const char[] name)
{
    if (!g_RenownInvasion)
    {
        return false;
    }
    if (StrEqual(name, "mvm_wave_complete", false) || StrEqual(name, "mvm_adv_wave_complete_no_gates", false))
    {
        LoseRenownInvasionWave();
        return true;
    }
    if (StrEqual(name, "mvm_mission_complete", false))
    {
        if (g_RenownInvasionVictoryOrdered)
        {
            // Renown's own victory after the last bomb: the run is settled.
            g_RenownInvasionVictoryOrdered = false;
            RenownTrace("invasion_victory", "wave=%d", g_Wave);
            return true;
        }
        LoseRenownInvasionWave();
        return true;
    }
    if (StrEqual(name, "mvm_wave_failed", false))
    {
        // Only Renown's jumps reset the mission here: nothing was lost.
        RenownTrace("invasion_reset", "wave=%d", g_Wave);
        return true;
    }
    return false;
}

// ctf_flag_captured: the carrier reached the hatch. The win itself comes
// with the map's round win, once the deploy relay has played.
public void Event_RenownInvasionFlagCaptured(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_RenownInvasion || event.GetInt("capping_team") != view_as<int>(TFTeam_Blue))
    {
        return;
    }
    int capper = GetClientOfUserId(event.GetInt("capper"));
    g_RenownInvasionDeployer = IsRenownInvasionRobotPlayer(capper) ? capper : 0;
    AnnounceRenownInvasionDeploy(capper);
    // A map without a BLU game_round_win still wins the wave.
    CreateTimer(RENOWN_INVASION_WIN_DELAY, Timer_RenownInvasionDeployFallback, g_Wave, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownInvasionDeployFallback(Handle timer, any wave)
{
    if (g_RenownInvasion && g_Wave == wave && g_RenownInvasionSettledWave != wave)
    {
        RenownTrace("invasion_deploy_fallback", "wave=%d", wave);
        OnRenownInvasionBombDetonated();
    }
    return Plugin_Stop;
}

// The map's round win for BLU: the bomb went off. The wave is won.
void OnRenownInvasionBombDetonated()
{
    int wave = g_Wave;
    if (g_RenownInvasionSettledWave == wave || !IsRenownMvmWaveRunning())
    {
        return;
    }
    g_RenownInvasionSettledWave = wave;
    g_RenownInvasionLossStreak = 0;
    int deployer = g_RenownInvasionDeployer;
    g_RenownInvasionDeployer = 0;
    bool last = wave >= GetRenownTotalWaves();
    ShowRenownInvasionWaveTime(wave, true);
    RecordRenownInvasionDeploy(deployer);
    PayRenownInvasionTeam(GetRenownInvasionWavePay(wave), 0, "wave");
    RenownTrace("invasion_wave_won", "wave=%d last=%d deployer=%d", wave, last, deployer);
    LogMessage("Renown Invasion: the robots won wave %d of %d on %s", wave, GetRenownTotalWaves(), g_CurrentMap);
    // A Mission's clear: credit, stars, the live record, the timer split, and
    // on the last wave the completed run.
    EventMvmWaveComplete();
    AdvanceRenownInvasionWaveContracts(last);
    CreateTimer(RENOWN_INVASION_WIN_DELAY, Timer_RenownInvasionAfterWin, last ? 0 : wave + 1, TIMER_FLAG_NO_MAPCHANGE);
}

// 0 is the mission's victory; otherwise the 1-based wave to set up.
public Action Timer_RenownInvasionAfterWin(Handle timer, any nextWave)
{
    if (!g_RenownInvasion)
    {
        return Plugin_Stop;
    }
    if (nextWave == 0)
    {
        g_RenownInvasionVictoryOrdered = true;
        RunRenownCheatCommand("tf_mvm_force_victory", "");
        return Plugin_Stop;
    }
    JumpRenownInvasionToWave(nextWave);
    return Plugin_Stop;
}

// RED held: the wave is lost and starts again, or the run ends.
void LoseRenownInvasionWave()
{
    int wave = g_Wave;
    if (g_RenownInvasionSettledWave == wave)
    {
        return;
    }
    g_RenownInvasionSettledWave = wave;
    g_RenownInvasionLossStreak++;
    ShowRenownInvasionWaveTime(wave, false);
    RenownTrace("invasion_wave_lost", "wave=%d streak=%d", wave, g_RenownInvasionLossStreak);
    LogMessage("Renown Invasion: RED held wave %d on %s (%d lost in a row)", wave, g_CurrentMap, g_RenownInvasionLossStreak);
    // Nobody clears a lost wave; its retry is credited from its own start.
    CloseRenownWaveCredit();
    OnRenownBossesWaveFailed();
    if (g_RenownInvasionLossStreak < RENOWN_INVASION_LOSS_LIMIT)
    {
        OnRenownLiveWaveRestarted();
        RenownChatAll("RED held wave {value}%d{reset}. It starts again ({value}%d{reset} of %d lost in a row).", wave, g_RenownInvasionLossStreak, RENOWN_INVASION_LOSS_LIMIT);
        CreateTimer(RENOWN_INVASION_LOSS_DELAY, Timer_RenownInvasionRetry, wave, TIMER_FLAG_NO_MAPCHANGE);
        return;
    }
    g_RenownInvasionLossStreak = 0;
    RenownChatAll("{error}RED held %d waves in a row.{reset} The invasion has failed.", RENOWN_INVASION_LOSS_LIMIT);
    ShowRenownSharedMessage("INVASION FAILED\nRED held 3 waves in a row");
    OnRenownLiveWaveFailed();
    OnRenownTimerWaveFailed();
    FinishRenownRun(false);
    OnRenownPlaylistRunEnded();
    // A new run starts from wave 1 if the map stays.
    ResetRenownInvasionCreditsAll();
    CreateTimer(RENOWN_INVASION_LOSS_DELAY, Timer_RenownInvasionRetry, 1, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownInvasionRetry(Handle timer, any wave)
{
    if (g_RenownInvasion)
    {
        JumpRenownInvasionToWave(wave);
    }
    return Plugin_Stop;
}

// TF2's own wave jump: the wave is set up fresh, between waves, with no
// cash added for skipped waves (the ledger pays the robots).
void JumpRenownInvasionToWave(int wave)
{
    char arguments[16];
    FormatEx(arguments, sizeof(arguments), "%d", wave);
    g_RenownInvasionSettledWave = 0;
    RunRenownCheatCommand("tf_mvm_jump_to_wave", arguments);
    RenownTrace("invasion_jump", "wave=%d", wave);
}
