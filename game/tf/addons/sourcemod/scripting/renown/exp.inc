#if defined _RENOWN_EXP_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_INCLUDED

// Free-for-all Expeditions: a public server like any TF2 server, with robots
// that never stop coming. Join and leave at any time. Each merc's run is
// their own session, and robots spawn anywhere on the map.
//
//   exp_rules.inc     the pure rules (merc cap, stars, session ids)
//   exp_endless.inc   TF2's endless waves and settings
//   exp_session.inc   each merc's own run
//   session_totals.inc  the scoreboard, damage and robots of that run
//   exp_spawns.inc    robots spawn anywhere (nav mesh, include/navfile.inc)
//   exp_doors.inc     a normal map's stage doors and walls are open
//   merc_spawns.inc   mercs start at random spots, no shelter in the spawn room
//   exp_public.inc    browser name, tags, no password, join RED and spawn
//   exp_hud.inc       the Gauntlet line and the words players read
//   exp_config.inc    the admin's tunables
//   exp_tanks.inc     no Tanks: they are removed as they appear
//   expedition_boosts.inc  ammo, regen, fire rate, reload and max health
//   robot_scale.inc   robots by squad size and modifiers, in every mode

#include <navfile>
#include "renown/exp_rules.inc"
#include "renown/exp_endless.inc"
#include "renown/robot_scale.inc"
#include "renown/exp_session.inc"
#include "renown/session_totals.inc"
#include "renown/exp_spawns.inc"
#include "renown/exp_doors.inc"
#include "renown/merc_spawns.inc"
#include "renown/exp_public.inc"
#include "renown/exp_hud.inc"
#include "renown/exp_config.inc"
#include "renown/exp_tanks.inc"
#include "renown/expedition_boosts.inc"

// Map start, before the run starts: no sessions, places found again for
// the new map. Sessions were closed at the last map's end.
void RenownExpeditionMapStart()
{
    ResetRenownExpeditionSpawns();
    ResetRenownMercSpawns();
    ResetRenownTickWork();
    ResetRenownStageDoors();
    g_ExpHudNextAt = 0.0;
    g_ExpSlotsWarned = false;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ClearRenownSession(client);
        g_ExpJoinUserId[client] = 0;
    }
}

// The mode is set (SetMode, configs, a playlist answer). An Expedition
// takes the server's team size and makes it public; any other
// mode gets TF2's and the operator's values back. True in an Expedition.
bool ApplyRenownExpeditionMode()
{
    if (IsRenownExpeditionMode())
    {
        ApplyRenownExpeditionPublic();
        ApplyRenownExpeditionLimits();
        return true;
    }
    RestoreRenownExpeditionPublic();
    RestoreRenownExpeditionCvars();
    ClearRenownExpeditionBoosts();
    return false;
}

// An objective ended an Expedition run (a Raid or Escort clock, a wipe under
// No Respawns, the Courier). Every session was saved with the run. A busy
// server keeps its map and starts a new run at once; only an empty one moves
// on with the playlist.
void OnRenownExpeditionRunEnded()
{
    // A Raid or an Escort is one mission: it never starts again here, the
    // playlist moves on (mission_end.inc). A plain Expedition is endless.
    if (IsRenownOneMissionRun())
    {
        HoldRenownMissionOver(g_RunCompleted ? "the mission was won" : "the mission was lost", g_RunCompleted);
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

// A new run on this map: the mercs here begin new sessions on the next
// rules tick.
void OnRenownExpeditionRunStarted()
{
    // An Expedition announces its one wave once per run (one_wave.inc).
    OnRenownOneWaveRunStarted();
    // A new mission: nothing is held (mission_end.inc).
    OnRenownMissionEndRunStarted();
    // A new Gauntlet: a new squad, no perks, the Spare Parts back.
    OnRenownGauntletRunStarted();
}
