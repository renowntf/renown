#if defined _RENOWN_PLAYLIST_NO_RESPAWN_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_NO_RESPAWN_INCLUDED

// No Respawns (modifier no_respawn): a merc who goes down never respawns on
// their own, not when a wave ends either. Only a grave revive brings them
// back; the grave and its revive marker work as always. It holds RED's
// respawns the way Hardcore does (playlist_effects.inc), for the whole run.
// When every merc on RED is down, nobody is left to revive anyone: the
// robots take the wave the way a deployed bomb does (run_outcome.inc). In
// every mode the wave starts again with every merc back and the run goes on
// (#239). When a merc leaves RED or the server the squad is counted again,
// and one who was down is still down when they are back
// (no_respawn_leavers.inc).
//
// A Gauntlet (gauntlet.inc) holds respawns the same way for each wave, and
// lets go when the wave is cleared. Its wipe costs a Spare Part while the
// squad has one.
// Included from playlist.inc.

// A second after a death or a leave, so a revive finishing on the same tick and TF2's
// own death handling are done before the squad is counted.
#define RENOWN_NO_RESPAWN_WIPE_DELAY 1.0

// Whether a downed merc stays down now: No Respawns, or a Gauntlet wave.
bool IsRenownNoRespawnHeld()
{
    return (RenownModifierActive(Modifier_NoRespawn) && g_RunActive) || IsRenownGauntletWaveLive();
}

// From the death of a merc (events_players.inc). A Dead Ringer feign is not
// a death and never comes here.
void OnRenownNoRespawnDeath(int client)
{
    if (!IsRenownNoRespawnHeld())
    {
        return;
    }
    if (HoldRenownRedRespawns())
    {
        PrintHintText(client, IsRenownGauntletRun() ? "Down for this wave\nOnly a revive at your grave brings you back" : "No Respawns\nOnly a revive at your grave brings you back");
    }
    RenownTrace("no_respawn_down", "client=%d", client);
    NoteRenownMercDown(client);
    StartRenownNoRespawnCheck();
}

// Counts the squad in a moment: a merc went down, left or came back down.
void StartRenownNoRespawnCheck()
{
    CreateTimer(RENOWN_NO_RESPAWN_WIPE_DELAY, Timer_RenownNoRespawnWipe, g_PlaylistSerial, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownNoRespawnWipe(Handle timer, any serial)
{
    if (serial != g_PlaylistSerial || !IsRenownNoRespawnHeld())
    {
        return Plugin_Stop;
    }
    if (!IsRenownMvmWaveRunning())
    {
        // Down between two waves: the squad is counted once the next runs.
        return Plugin_Continue;
    }
    CheckRenownNoRespawnWipe();
    return Plugin_Stop;
}

// The mercs on RED who stand; `mercs` gets how many are on RED.
int CountRenownStandingMercs(int &mercs)
{
    mercs = 0;
    int standing = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || GetClientTeam(client) != RenownMercTeam())
        {
            continue;
        }
        mercs++;
        // A Gauntlet Phoenix about to stand the merc up counts as standing.
        if (IsPlayerAlive(client) || IsRenownGauntletPhoenixPending(client))
        {
            standing++;
        }
    }
    return standing;
}

// Every merc on RED is down: the wave starts again in every mode, and a
// Gauntlet spends a Spare Part if it has one.
void CheckRenownNoRespawnWipe()
{
    if (!IsRenownNoRespawnHeld() || !IsRenownMvmWaveRunning())
    {
        return;
    }
    int mercs;
    int standing = CountRenownStandingMercs(mercs);
    if (mercs == 0 || standing > 0)
    {
        return;
    }
    RenownTrace("no_respawn_wipe", "mercs=%d", mercs);
    if (IsRenownGauntletRun())
    {
        OnRenownGauntletWipe();
        return;
    }
    // Only the wave is lost, in every mode: it starts again (#239).
    RenownChatAll("{error}Every merc is down{reset}, the wave restarts");
    ShowRenownAnnouncement("SQUAD DOWN\nEvery merc is down\nThe wave starts again");
    EndRenownRunAsLoss("every merc is down under No Respawns");
}

#include "renown/no_respawn_leavers.inc"
