#if defined _RENOWN_EXP_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_INCLUDED

// Free-for-all Expeditions: a public server like any TF2 server, with robots
// that never stop coming. Join and leave at any time. Players see Threat N
// instead of a shared wave count, each merc's run is their own session, and
// robots spawn anywhere on the map.
//
//   exp_rules.inc     the pure rules (threat, robots at once, stars, ...)
//   exp_threat.inc    threat and what it does to the robots
//   exp_session.inc   each merc's own run
//   exp_spawns.inc    robots spawn anywhere (nav mesh, include/navfile.inc)
//   exp_public.inc    browser name, tags, no password, join RED and spawn
//   exp_hud.inc       the Threat line and the words players read
//   exp_config.inc    threat for the API, the admin's tunables
//   exp_tanks.inc     no Tanks: they are removed as they appear

#include <navfile>
#include "renown/exp_rules.inc"
#include "renown/exp_threat.inc"
#include "renown/exp_session.inc"
#include "renown/exp_spawns.inc"
#include "renown/exp_public.inc"
#include "renown/exp_hud.inc"
#include "renown/exp_config.inc"
#include "renown/exp_tanks.inc"

// Map start, before the run starts: threat 1, no sessions, places found
// again for the new map. Sessions were closed at the last map's end.
void RenownExpeditionMapStart()
{
    ResetRenownExpeditionSpawns();
    g_RenownThreat = 1;
    g_ExpHudNextAt = 0.0;
    g_ExpSlotsWarned = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ClearRenownSession(client);
        ResetRenownThreatClient(client);
        g_ExpJoinUserId[client] = 0;
    }
}

// The mode is set (SetMode, configs, a playlist answer). An Expedition
// takes the server's team size and robots and makes it public; any other
// mode gets TF2's and the operator's values back. True in an Expedition.
bool ApplyRenownExpeditionMode()
{
    if (IsRenownThreatActive())
    {
        ApplyRenownExpeditionPublic();
        ApplyRenownExpeditionLimits();
        return true;
    }
    RestoreRenownExpeditionPublic();
    RestoreRenownThreatCvars();
    return false;
}

// An objective ended an Expedition run (a Raid or Escort clock, a wipe under
// No Respawns, the Courier). Every session was saved with the run. A busy
// server keeps its map and starts a new run at once; only an empty one moves
// on with the playlist.
void OnRenownExpeditionRunEnded()
{
    // An Expedition, a Raid or an Escort is one mission: it never starts
    // again here, the playlist moves on (mission_end.inc).
    if (IsRenownOneMissionRun())
    {
        HoldRenownMissionOver(g_RunCompleted ? "the mission was won" : "the mission was lost");
        OnRenownPlaylistRunEnded();
        return;
    }
    if (CountRenownExpeditionMercs() > 0)
    {
        RenownTrace("expedition_new_run", "mercs=%d", CountRenownExpeditionMercs());
        StartRenownRun();
        return;
    }
    OnRenownPlaylistRunEnded();
}

// A new run on this map: threat starts at 1, and the mercs here begin new
// sessions on the next rules tick.
void OnRenownExpeditionRunStarted()
{
    // An Expedition announces its one wave once per run (one_wave.inc).
    OnRenownOneWaveRunStarted();
    // A new mission: nothing is held, the Expedition's clock starts over.
    OnRenownMissionEndRunStarted();
    if (IsRenownThreatActive())
    {
        ResetRenownThreat();
    }
    // A new Gauntlet: a new squad, no perks, the Spare Parts back.
    OnRenownGauntletRunStarted();
}
