#if defined _RENOWN_LOST_WAVE_INCLUDED
    #endinput
#endif
#define _RENOWN_LOST_WAVE_INCLUDED

// A lost wave of an Expedition or a Gauntlet starts again as the same wave
// (#693). Both play TF2's endless MvM, which keeps no checkpoint: after a
// robot win TF2 starts again from wave 1 and takes the upgrades back. So
// shortly before that restart Renown sends TF2 there twice with TF2's own
// command, in one go:
//   1. to wave 1 with endless off, which saves the upgrades every merc has.
//      TF2's checkpoint command would not do: it fails past the mission's
//      last wave, and endless goes on past it;
//   2. to the lost wave with endless on, which gives the upgrades back.
// Without the command's second value the squad keeps its credits. Each jump
// restarts the round. Only the second is the lost wave for the rest of the
// plugin (mvm_wave_failed, events.inc). A Gauntlet wave whose last robots never
// came goes to the next wave the same way (gauntlet_wave_end.inc). Included
// from run_outcome.inc.

// TF2 shows a robot win for 5 seconds, then starts the round again.
#define RENOWN_LOST_WAVE_DELAY 4.0

// The jump that only saves the upgrades is on.
bool g_RenownLostWaveSaving;

bool IsRenownLostWaveSaving()
{
    return g_RenownLostWaveSaving;
}

void InitRenownLostWave()
{
    HookEventEx("teamplay_round_win", Event_RenownLostWave, EventHookMode_Post);
}

// The pure rule: only endless MvM forgets its wave, and wave 1 is where it
// starts again anyway. A run that is over goes nowhere.
bool RenownKeepsLostWave(bool robotsWon, bool expedition, bool endless, bool over, int wave)
{
    return robotsWon && expedition && endless && !over && wave > 1;
}

bool ShouldKeepRenownLostWave(bool robotsWon, int wave)
{
    return IsRenownMvmRuntime() && g_CvarMvmEndless != null
        && RenownKeepsLostWave(robotsWon, g_Mode == Mode_Expedition, g_CvarMvmEndless.BoolValue, IsRenownMissionOver() || IsRenownRunLost(), wave);
}

public void Event_RenownLostWave(Event event, const char[] name, bool dontBroadcast)
{
    int wave = ReadRenownMvmCurrentWave();
    if (ShouldKeepRenownLostWave(event.GetInt("team") == RenownRobotTeam(), wave))
    {
        CreateTimer(RENOWN_LOST_WAVE_DELAY, Timer_RenownKeepLostWave, wave, TIMER_FLAG_NO_MAPCHANGE);
    }
}

// TF2 saves the upgrades at a jump by itself, but not in endless MvM.
bool RenownJumpLosesUpgrades(bool mvm, bool endless)
{
    return mvm && endless;
}

// Sends TF2 to this wave, counted from 1, with the upgrades every merc has
// now. False without the command.
bool JumpRenownToWaveWithUpgrades(int wave)
{
    if (RenownJumpLosesUpgrades(IsRenownMvmRuntime(), g_CvarMvmEndless != null && g_CvarMvmEndless.BoolValue))
    {
        g_RenownLostWaveSaving = true;
        SetConVarInt(g_CvarMvmEndless, 0);
        RunRenownCheatCommand("tf_mvm_jump_to_wave", "1");
        SetConVarInt(g_CvarMvmEndless, 1);
        g_RenownLostWaveSaving = false;
    }
    char target[16];
    IntToString(wave, target, sizeof(target));
    return RunRenownCheatCommand("tf_mvm_jump_to_wave", target);
}

public Action Timer_RenownKeepLostWave(Handle timer, any wave)
{
    // A vote, a jump or a new mission in between already went elsewhere.
    if (GameRules_GetRoundState() != RoundState_TeamWin || ReadRenownMvmCurrentWave() != wave || !ShouldKeepRenownLostWave(true, wave))
    {
        return Plugin_Stop;
    }
    if (JumpRenownToWaveWithUpgrades(wave))
    {
        RenownTrace("wave_kept", "wave=%d", wave);
        LogMessage("Renown starts lost wave %d on %s again", wave, g_CurrentMap);
    }
    return Plugin_Stop;
}
