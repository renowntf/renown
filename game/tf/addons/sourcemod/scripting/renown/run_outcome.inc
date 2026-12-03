#if defined _RENOWN_RUN_OUTCOME_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_OUTCOME_INCLUDED

// Ending a run from an objective: a wipe under No Respawns, or every raid
// point or escort leg done.
//
// In MvM the round is won the game's own way, with a game_round_win entity.
// A BLU win is a lost wave, the same as a deployed bomb, and TF2's
// mvm_wave_failed closes a Mission's run (events.inc). An Expedition is
// never lost: there the same lost wave just starts again, with everyone
// back. The one exception is a Gauntlet whose squad wiped with no Spare Part
// left (gauntlet.inc): that run is lost like a Mission's, and the playlist
// moves on. A RED win is a won run, so the run is closed here as completed
// and reported like every other run.

// False when the game_round_win could not be made.
bool ForceRenownRoundWin(TFTeam team)
{
    if (!IsRenownMvmRuntime())
    {
        return false;
    }
    int roundWin = CreateEntityByName("game_round_win");
    if (roundWin == -1)
    {
        return false;
    }
    char teamText[4];
    IntToString(view_as<int>(team), teamText, sizeof(teamText));
    DispatchKeyValue(roundWin, "TeamNum", teamText);
    DispatchKeyValue(roundWin, "force_map_reset", "1");
    if (!DispatchSpawn(roundWin))
    {
        if (IsValidEntity(roundWin))
        {
            AcceptEntityInput(roundWin, "Kill");
        }
        return false;
    }
    SetVariantInt(view_as<int>(team));
    AcceptEntityInput(roundWin, "SetTeam");
    AcceptEntityInput(roundWin, "RoundWin");
    CreateTimer(1.0, Timer_RemoveEntity, EntIndexToEntRef(roundWin), TIMER_FLAG_NO_MAPCHANGE);
    return true;
}

// The robots win the round. In a Mission that loses the run; without MvM
// there is no round to win, so the run is closed here instead. In an
// Expedition only the wave is lost: it starts again and the run goes on,
// unless it is a Gauntlet out of Spare Parts.
void EndRenownRunAsLoss(const char[] reason)
{
    if (!g_RunActive)
    {
        return;
    }
    if (g_Mode == Mode_Expedition && !IsRenownGauntletRunLost())
    {
        RenownTrace("expedition_wave_lost", "%s", reason);
        LogMessage("Renown restarts the wave on %s: %s. An Expedition is never lost.", g_CurrentMap, reason);
        ForceRenownRoundWin(TFTeam_Blue);
        return;
    }
    RenownTrace("objective_loss", "%s", reason);
    LogMessage("Renown ends the run on %s as lost: %s", g_CurrentMap, reason);
    if (ForceRenownRoundWin(TFTeam_Blue))
    {
        return;
    }
    FinishRenownRun(false);
    OnRenownObjectiveRunEnded();
}

// RED wins the round, and the run is closed as completed: every merc who was
// there for the waves played is credited the way a won mission is.
void EndRenownRunAsWin(const char[] reason)
{
    if (!g_RunActive)
    {
        return;
    }
    RenownTrace("objective_win", "%s", reason);
    LogMessage("Renown ends the run on %s as won: %s", g_CurrentMap, reason);
    // The wave in play counts as cleared, as at the end of a mission.
    SettleRenownWaveCredit(g_Wave);
    FinishRenownRun(true);
    ForceRenownRoundWin(TFTeam_Red);
    OnRenownObjectiveRunEnded();
}

// After a run an objective ended: an Expedition keeps a busy server's map
// (exp.inc), a lost Gauntlet and any other mode move on with the playlist.
void OnRenownObjectiveRunEnded()
{
    if (IsRenownGauntletRunLost())
    {
        OnRenownGauntletRunLost();
        return;
    }
    if (g_Mode == Mode_Expedition)
    {
        OnRenownExpeditionRunEnded();
        return;
    }
    OnRenownPlaylistRunEnded();
}
