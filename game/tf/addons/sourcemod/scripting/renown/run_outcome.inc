#if defined _RENOWN_RUN_OUTCOME_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_OUTCOME_INCLUDED

// Ending a run from an objective: a wipe under No Respawns, or every raid
// point or escort leg done.
//
// In MvM the round is won the game's own way, with a game_round_win entity.
// A BLU win is a lost wave, the same as a deployed bomb. A lost wave does not
// end a Mission's or Attack on Teufort's run (events.inc): it just starts
// again, with everyone back. It ends the run as lost in a Gauntlet whose
// squad wiped with no Spare Part left (gauntlet.inc), and in a Raid or an
// Escort, which are one mission that ends (mission_end.inc): the playlist
// moves on. A plain Expedition is endless and plays the batch again. A RED win is a won run, so the run is closed here as
// completed and reported like every other run.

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

// The robots win the round. Only the wave is lost: it starts again and the
// run goes on (events.inc), unless it is a Gauntlet out of Spare Parts or a
// mission that ends. Without MvM there is no round to win, so the run is
// closed here instead.
void EndRenownRunAsLoss(const char[] reason)
{
    if (!g_RunActive)
    {
        return;
    }
    MarkRenownMissionLost();
    if (!IsRenownRunLost())
    {
        RenownTrace("wave_lost", "%s", reason);
        LogMessage("Renown restarts the wave on %s: %s. A lost wave never ends the run.", g_CurrentMap, reason);
        if (ForceRenownRoundWin(TFTeam_Blue))
        {
            return;
        }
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
    // A mission that ends is held before TF2's round reset (mission_end.inc).
    if (IsRenownOneMissionRun())
    {
        HoldRenownMissionOver("the mission was won");
    }
    ForceRenownRoundWin(TFTeam_Red);
    OnRenownObjectiveRunEnded();
}

// After a run an objective ended: a lost Gauntlet, a Raid or an Escort
// (exp.inc) and any other mode move on with the playlist.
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

// One mission that ends: Raid and Escort.
#include "renown/mission_end.inc"
