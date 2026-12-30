#if defined _RENOWN_MISSION_END_INCLUDED
    #endinput
#endif
#define _RENOWN_MISSION_END_INCLUDED

// One mission that ends (titantf/titan#611, renowntf/renown#85).
//
// A Raid and an Escort are one wave (one_wave.inc) and one mission. Each has
// one way to win, and the mission ends for good when it is won:
//
//   Raid      every point captured in time
//   Escort    the Civilian through every drop point in time
//   Civilian  every Engineer still up when the clock runs out
//   Fort      the fort still standing when the clock runs out
//
// A lost wave never ends the run (renowntf/renown#239), as in TF2's own MvM:
// a wave the robots take, a clock that runs out and a wipe under No Respawns
// (playlist_no_respawn.inc) all start the wave again with the squad still
// there (events.inc), and the objective starts again with it
// (run_objective.inc). A won mission closes the run, TF2 shows the round's
// winner, every merc gets the end screen (end_screen.inc), and the playlist
// moves on to the next mission (playlist_rotation.inc). Until
// the map changes the server holds: no ready starts another wave and nothing
// opens a new run, so the same mission never starts again on its own.
//
// A plain Expedition is endless survival (#88): it has no clock and no end,
// and a lost batch plays again (exp.inc). A Gauntlet keeps its own waves and
// Spare Parts (gauntlet.inc); a Mission plays to its last wave as before.
//
// With no playlist, or no next map it can load, the hold ends with a change
// to SourceMod's next map once the end screens are closed.
// Included from run_outcome.inc.

// How often the hold looks whether the playlist is moving on.
#define RENOWN_MISSION_END_CHECK 1.0

// The run of this map ended for good; cleared by a new run or a new map.
bool g_RenownMissionOver;
float g_RenownMissionOverAt;
int g_RenownMissionOverSerial;
// How it ended, for the line at the top until the map changes.
bool g_RenownMissionOverWon;
RenownObjective g_RenownMissionOverObjective;
Handle g_RenownMissionOverHud;

// From CreateRenownObjectiveConVars (run_objective.inc).
void CreateRenownMissionEndConVars()
{
    AddCommandListener(Listener_RenownMissionOverReady, "tournament_player_readystate");
    g_RenownMissionOverHud = CreateHudSynchronizer();
}

// From RenownObjectiveMapStart: a new map is a new mission.
void RenownMissionEndMapStart()
{
    g_RenownMissionOver = false;
    g_RenownMissionOverSerial++;
}

// From OnRenownExpeditionRunStarted: a run started by hand (an admin, a mode
// switch) is a new mission on this map.
void OnRenownMissionEndRunStarted()
{
    g_RenownMissionOver = false;
    g_RenownMissionOverSerial++;
}

bool IsRenownMissionOver()
{
    return g_RenownMissionOver;
}

// The pure rule: the run that ends for good is a Raid or an Escort. A plain
// Expedition is endless survival (#88).
bool RenownRunEndsMission(bool expedition, RenownObjective objective)
{
    return RenownIsOneWaveRun(expedition, objective) && !RenownIsEndlessRun(expedition, objective);
}

bool IsRenownOneMissionRun()
{
    return RenownRunEndsMission(g_Mode == Mode_Expedition, GetRenownRunObjective());
}

// The run is lost for good: only a Gauntlet whose whole squad left
// (gauntlet_squad.inc). A lost wave never ends a run (#239).
bool IsRenownRunLost()
{
    return IsRenownGauntletRunLost();
}

// A lost wave (events.inc) in a Raid or an Escort: the objective stops and
// starts again with the wave (run_objective.inc), and the run goes on. With
// tell, the mercs hear why. True when this run is a Raid or an Escort.
bool RetryRenownMissionOnWave(bool tell)
{
    if (!IsRenownOneMissionRun())
    {
        return false;
    }
    RenownObjective objective = GetRenownRunObjective();
    RenownTrace("objective_wave_retry", "objective=%s wave=%d", g_RenownObjectiveIds[objective], g_Wave);
    StopRenownRaid();
    if (g_EscortVip)
    {
        StopRenownEscort(true);
    }
    // A restart vote sends no round end (sidequest.inc), and their clock would
    // go on to a win in the setup.
    StopSideQuestCivilian();
    StopSideQuestFort();
    if (!tell)
    {
        return true;
    }
    EmitSoundToAll(RENOWN_SOUND_MISSION_FAIL);
    if (objective == RenownObjective_Raid)
    {
        RenownChatAll("{error}The robots took the wave{reset}, the raid starts again");
        ShowRenownAnnouncement("RAID FAILED\nThe robots took the wave\nThe wave starts again");
    }
    else if (objective == RenownObjective_Civilian)
    {
        RenownChatAll("{error}The robots took the wave{reset}, the Engineers start again");
        ShowRenownAnnouncement("CIVILIAN FAILED\nThe robots took the wave\nThe wave starts again");
    }
    else if (objective == RenownObjective_Fort)
    {
        RenownChatAll("{error}The robots took the wave{reset}, the fort starts again");
        ShowRenownAnnouncement("DEFEND THE FORT FAILED\nThe robots took the wave\nThe wave starts again");
    }
    else
    {
        RenownChatAll("{error}The robots took the wave{reset}, the escort starts again");
        ShowRenownAnnouncement("ESCORT FAILED\nThe robots took the wave\nThe wave starts again");
    }
    return true;
}

// The run is over for good: hold the map until the playlist moves on.
void HoldRenownMissionOver(const char[] reason, bool won)
{
    if (g_RenownMissionOver)
    {
        return;
    }
    g_RenownMissionOver = true;
    g_RenownMissionOverAt = GetEngineTime();
    g_RenownMissionOverWon = won;
    g_RenownMissionOverObjective = GetRenownRunObjective();
    g_RenownMissionOverSerial++;
    RenownTrace("mission_over", "%s", reason);
    LogMessage("Renown mission over on %s: %s. No new wave until the next map.", g_CurrentMap, reason);
    CreateTimer(RENOWN_MISSION_END_CHECK, Timer_RenownMissionOverFallback, g_RenownMissionOverSerial, TIMER_FLAG_NO_MAPCHANGE | TIMER_REPEAT);
    ShowRenownMissionOverLine();
}

// "Escort won · next mission in 18 s" at the top of the screen, where the
// mission's own line was, from the end until the map changes
// (renowntf/renown#137). TF2 resets the round about 5 s after the win and
// shows wave 1 again; this line says the mission is over all along.
void ShowRenownMissionOverLine()
{
    char mode[16];
    int red = 219, green = 164, blue = 65;
    if (g_RenownMissionOverObjective == RenownObjective_Raid)
    {
        strcopy(mode, sizeof(mode), "Raid");
        red = 207;
        green = 106;
        blue = 50;
    }
    else if (g_RenownMissionOverObjective == RenownObjective_Escort)
    {
        strcopy(mode, sizeof(mode), "Escort");
    }
    else if (g_RenownMissionOverObjective == RenownObjective_Civilian)
    {
        strcopy(mode, sizeof(mode), "Civilian");
    }
    else if (g_RenownMissionOverObjective == RenownObjective_Fort)
    {
        strcopy(mode, sizeof(mode), "Defend the Fort");
    }
    else
    {
        return;
    }
    float changeAt = GetRenownMissionOverChangeAt();
    int seconds = changeAt > 0.0 ? RoundToCeil(changeAt - GetEngineTime()) : 0;
    char line[96];
    FormatRenownMissionOverLine(line, sizeof(line), mode, g_RenownMissionOverWon, seconds, RenownEndScreensHoldMap());
    ShowRenownObjectiveHud(g_RenownMissionOverHud, red, green, blue, RENOWN_MISSION_END_CHECK + 0.35, line);
}

// When the next map loads: the playlist's change, or the hold's own
// fallback below when no playlist moves on. 0.0 while it is not known yet.
float GetRenownMissionOverChangeAt()
{
    float scheduled = GetRenownPlaylistChangeAt();
    if (scheduled > 0.0)
    {
        return scheduled;
    }
    return IsRenownPlaylistRotationIdle() ? g_RenownMissionOverAt + GetRenownPlaylistRotateDelay() : 0.0;
}

// The pure rule: seconds left first, then the end screens that keep the
// map, then the load itself.
void FormatRenownMissionOverLine(char[] line, int maxlen, const char[] mode, bool won, int seconds, bool screens)
{
    if (seconds > 0)
    {
        FormatEx(line, maxlen, "%s %s · next mission in %d s", mode, won ? "won" : "lost", seconds);
    }
    else if (screens)
    {
        FormatEx(line, maxlen, "%s %s · next mission when the end screens close", mode, won ? "won" : "lost");
    }
    else
    {
        FormatEx(line, maxlen, "%s %s · next mission is loading", mode, won ? "won" : "lost");
    }
}

// The pure rule: while the mission is over, only a ready that would start
// a wave is held back; un-readying always goes through.
bool RenownMissionOverHoldsReady(bool over, bool want, bool ready)
{
    return over && want && !ready;
}

public Action Listener_RenownMissionOverReady(int client, const char[] command, int argc)
{
    if (!g_RenownMissionOver || client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return Plugin_Continue;
    }
    bool ready = GameRules_GetProp("m_bPlayerReady", 1, client) != 0;
    bool want = argc >= 1 ? GetCmdArgInt(1) != 0 : !ready;
    if (!RenownMissionOverHoldsReady(g_RenownMissionOver, want, ready))
    {
        return Plugin_Continue;
    }
    if (!IsFakeClient(client))
    {
        PrintCenterText(client, "Mission over, the next one is loading");
    }
    return Plugin_Handled;
}

// The playlist takes the server to the next mission. When it cannot (no
// playlist, or a next map this server does not have) the hold would keep
// the server on a finished mission, so once the end screens are closed and
// the playlist's usual wait has passed, SourceMod's next map loads instead.
public Action Timer_RenownMissionOverFallback(Handle timer, any serial)
{
    if (serial != g_RenownMissionOverSerial || !g_RenownMissionOver)
    {
        return Plugin_Stop;
    }
    ShowRenownMissionOverLine();
    if (!IsRenownPlaylistRotationIdle() || RenownEndScreensHoldMap())
    {
        return Plugin_Continue;
    }
    if (GetEngineTime() < g_RenownMissionOverAt + GetRenownPlaylistRotateDelay())
    {
        return Plugin_Continue;
    }
    char next[PLATFORM_MAX_PATH], found[PLATFORM_MAX_PATH];
    if (!GetNextMap(next, sizeof(next)) || next[0] == '\0' || FindMap(next, found, sizeof(found)) == FindMap_NotFound)
    {
        strcopy(next, sizeof(next), g_CurrentMap);
    }
    RenownTrace("mission_over_next_map", "map=%s", next);
    LogMessage("Renown mission over on %s and the playlist has no next map; loading %s", g_CurrentMap, next);
    ForceChangeLevel(next, "Renown mission over");
    return Plugin_Stop;
}

#if defined RENOWN_TESTS
public void RenownTest_MissionEnd()
{
    AssertFalse("mission end: an Expedition is endless", RenownRunEndsMission(true, RenownObjective_None));
    AssertFalse("mission end: a Raid is endless", RenownRunEndsMission(true, RenownObjective_Raid));
    AssertFalse("mission end: an Escort is endless", RenownRunEndsMission(true, RenownObjective_Escort));
    AssertTrue("mission end: a Civilian ends", RenownRunEndsMission(true, RenownObjective_Civilian));
    AssertTrue("mission end: a Fort ends", RenownRunEndsMission(true, RenownObjective_Fort));
    AssertFalse("mission end: a Gauntlet keeps its Spare Parts", RenownRunEndsMission(true, RenownObjective_Gauntlet));
    AssertFalse("mission end: a Mission plays to its last wave", RenownRunEndsMission(false, RenownObjective_None));
    AssertTrue("mission end: a ready waits", RenownMissionOverHoldsReady(true, true, false));
    AssertFalse("mission end: an un-ready goes through", RenownMissionOverHoldsReady(true, false, true));
    AssertFalse("mission end: a ready during the mission goes through", RenownMissionOverHoldsReady(false, true, false));
    AssertTrue("mission end: a lost wave after the end opens no run", RenownMissionOverEventKeepsRunClosed("mvm_wave_failed"));
    AssertTrue("mission end: a wave start after the end opens no run", RenownMissionOverEventKeepsRunClosed("mvm_begin_wave"));
    char line[96];
    FormatRenownMissionOverLine(line, sizeof(line), "Escort", true, 18, true);
    AssertStrEq("mission end: the line counts down", line, "Escort won · next mission in 18 s");
    FormatRenownMissionOverLine(line, sizeof(line), "Raid", false, 0, true);
    AssertStrEq("mission end: open end screens keep the map", line, "Raid lost · next mission when the end screens close");
    FormatRenownMissionOverLine(line, sizeof(line), "Escort", true, 0, false);
    AssertStrEq("mission end: then the map loads", line, "Escort won · next mission is loading");
}

// Sends one game event through Renown's handler after the mission ended, as
// if TF2 reset the round or a wave began anyway. True when no run opened.
bool RenownMissionOverEventKeepsRunClosed(const char[] name)
{
    RenownMode savedMode = g_Mode;
    bool savedRun = g_RunActive;
    bool savedWave = g_LiveWaveRunning;
    bool savedOver = g_RenownMissionOver;
    int savedWaveNumber = g_Wave;
    g_Mode = Mode_Expedition;
    g_RunActive = false;
    g_LiveWaveRunning = true;
    g_RenownMissionOver = true;
    Event event = CreateEvent(name, true);
    if (event != null)
    {
        HandleRenownGameEvent(event, name);
        event.Cancel();
    }
    bool closed = event != null && !g_RunActive && g_Wave == savedWaveNumber;
    g_Mode = savedMode;
    g_RunActive = savedRun;
    g_LiveWaveRunning = savedWave;
    g_RenownMissionOver = savedOver;
    g_Wave = savedWaveNumber;
    return closed;
}
#endif
