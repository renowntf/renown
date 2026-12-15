#if defined _RENOWN_MISSION_END_INCLUDED
    #endinput
#endif
#define _RENOWN_MISSION_END_INCLUDED

// One mission that ends (titantf/titan#611, renowntf/renown#85).
//
// An Expedition, a Raid and an Escort are one wave (one_wave.inc) and one
// mission. Each has one way to win and ends for good when it is won or lost:
//
//   Raid      every point captured in time; the clock running out loses it
//   Escort    the Civilian through every drop point in time; the clock loses
//   Expedition  hold out for renown_expedition_seconds from the first robots
//
// A wipe under No Respawns loses any of them (playlist_no_respawn.inc), and
// a wave the robots take loses a Raid or an Escort; a plain Expedition plays
// a lost batch again, its clock still running. A loss is closed the way a
// Gauntlet out of Spare Parts is (events.inc). The run is closed (won or lost), TF2 shows the round's winner, every merc gets
// the end screen (end_screen.inc), and the playlist moves on to the next
// mission (playlist_rotation.inc). Until the map changes the server holds:
// no ready starts another wave and nothing opens a new run, so the same
// mission never starts again on its own. A Gauntlet keeps its own waves and
// Spare Parts (gauntlet.inc); a Mission plays to its last wave as before.
//
// With no playlist, or no next map it can load, the hold ends with a change
// to SourceMod's next map once the end screens are closed.
// Included from run_outcome.inc.

// How often the hold looks whether the playlist is moving on.
#define RENOWN_MISSION_END_CHECK 1.0
// How long a lost mission waits for TF2's lost wave before closing the run
// itself.
#define RENOWN_MISSION_LOSS_WAIT 5.0

ConVar g_CvarExpeditionSeconds;
// The run of this map ended for good; cleared by a new run or a new map.
bool g_RenownMissionOver;
// The robots won this run's one wave: TF2's lost wave closes it (events.inc).
bool g_RenownMissionLost;
float g_RenownMissionOverAt;
int g_RenownMissionOverSerial;
// The Expedition's own clock: started with the run's first robots.
bool g_ExpMissionClockStarted;
float g_ExpMissionEndsAt;
bool g_ExpMissionWarnedMinute;
bool g_ExpMissionWarnedTen;

// From CreateRenownObjectiveConVars (run_objective.inc).
void CreateRenownMissionEndConVars()
{
    g_CvarExpeditionSeconds = CreateConVar("renown_expedition_seconds", "1200", "Expeditions: seconds from the first robots until the mission ends and the mercs still in it win. 0 keeps it endless", FCVAR_NOTIFY, true, 0.0, true, 7200.0);
    AddCommandListener(Listener_RenownMissionOverReady, "tournament_player_readystate");
}

// From RenownObjectiveMapStart: a new map is a new mission.
void RenownMissionEndMapStart()
{
    g_RenownMissionOver = false;
    g_RenownMissionLost = false;
    g_RenownMissionOverSerial++;
    ResetRenownExpeditionMissionClock();
}

// From OnRenownExpeditionRunStarted: a run started by hand (an admin, a mode
// switch) is a new mission on this map.
void OnRenownMissionEndRunStarted()
{
    g_RenownMissionOver = false;
    g_RenownMissionLost = false;
    g_RenownMissionOverSerial++;
    ResetRenownExpeditionMissionClock();
}

bool IsRenownMissionOver()
{
    return g_RenownMissionOver;
}

// The pure rule: the run that ends for good is the one-wave run.
bool RenownRunEndsMission(bool expedition, RenownObjective objective)
{
    return RenownIsOneWaveRun(expedition, objective);
}

bool IsRenownOneMissionRun()
{
    return RenownRunEndsMission(g_Mode == Mode_Expedition, GetRenownRunObjective());
}

// The run is lost for good: a Gauntlet out of Spare Parts, or a mission that
// ends whose one wave the robots won.
bool IsRenownRunLost()
{
    return IsRenownGauntletRunLost() || (g_RenownMissionLost && IsRenownOneMissionRun());
}

// The pure rule: a lost wave ends a Raid or an Escort; a plain Expedition
// plays the batch again.
bool RenownLostWaveEndsMission(bool oneMission, RenownObjective objective)
{
    return oneMission && objective != RenownObjective_None;
}

// From EndRenownRunAsLoss (run_outcome.inc): the robots win the round and
// the run's lost wave ends the mission. If TF2 sends no lost wave, the run is
// closed here after a moment.
void MarkRenownMissionLost()
{
    if (!IsRenownOneMissionRun())
    {
        return;
    }
    g_RenownMissionLost = true;
    CreateTimer(RENOWN_MISSION_LOSS_WAIT, Timer_RenownMissionLossCheck, g_RenownMissionOverSerial, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownMissionLossCheck(Handle timer, any serial)
{
    if (serial != g_RenownMissionOverSerial || !g_RunActive || !g_RenownMissionLost)
    {
        return Plugin_Stop;
    }
    RenownTrace("mission_loss_no_event", "wave=%d", g_Wave);
    OnRenownLiveWaveFailed();
    FinishRenownRun(false);
    OnRenownObjectiveRunEnded();
    return Plugin_Stop;
}

// A lost wave (events.inc): in a Raid or an Escort it is the mission's end.
// True when it was.
bool LoseRenownMissionOnWave()
{
    RenownObjective objective = GetRenownRunObjective();
    if (g_RenownMissionLost || !RenownLostWaveEndsMission(IsRenownOneMissionRun(), objective))
    {
        return g_RenownMissionLost;
    }
    g_RenownMissionLost = true;
    RenownTrace("mission_wave_lost", "objective=%s", g_RenownObjectiveIds[objective]);
    StopRenownRaid();
    if (g_EscortVip)
    {
        StopRenownEscort(true);
    }
    EmitSoundToAll(RENOWN_SOUND_MISSION_FAIL);
    if (objective == RenownObjective_Raid)
    {
        RenownChatAll("{error}The robots took the wave{reset}, the raid is lost");
        ShowRenownAnnouncement("RAID FAILED\nThe robots took the wave\nThe robots win this round");
    }
    else
    {
        RenownChatAll("{error}The robots took the wave{reset}, the escort is lost");
        ShowRenownAnnouncement("ESCORT FAILED\nThe robots took the wave\nThe robots win this round");
    }
    return true;
}

// The run is over for good: hold the map until the playlist moves on.
void HoldRenownMissionOver(const char[] reason)
{
    if (g_RenownMissionOver)
    {
        return;
    }
    g_RenownMissionOver = true;
    g_RenownMissionOverAt = GetEngineTime();
    g_RenownMissionOverSerial++;
    ResetRenownExpeditionMissionClock();
    RenownTrace("mission_over", "%s", reason);
    LogMessage("Renown mission over on %s: %s. No new wave until the next map.", g_CurrentMap, reason);
    CreateTimer(RENOWN_MISSION_END_CHECK, Timer_RenownMissionOverFallback, g_RenownMissionOverSerial, TIMER_FLAG_NO_MAPCHANGE | TIMER_REPEAT);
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

// ---- The Expedition's clock ------------------------------------------------

void ResetRenownExpeditionMissionClock()
{
    g_ExpMissionClockStarted = false;
    g_ExpMissionEndsAt = 0.0;
    g_ExpMissionWarnedMinute = false;
    g_ExpMissionWarnedTen = false;
}

// The pure rule: a plain Expedition (no Raid or Escort clock of its own),
// unless an operator set it endless.
bool RenownExpeditionClockOn(bool oneMission, RenownObjective objective, int seconds)
{
    return oneMission && objective == RenownObjective_None && seconds > 0;
}

int GetRenownExpeditionMissionSecondsLeft()
{
    if (!g_ExpMissionClockStarted)
    {
        return 0;
    }
    float left = g_ExpMissionEndsAt - GetGameTime();
    return left > 0.0 ? RoundToCeil(left) : 0;
}

// The rules tick (exp_hud.inc). The clock starts with the run's first
// robots; an empty server starts it again for the next merc.
void TickRenownExpeditionMission()
{
    int seconds = g_CvarExpeditionSeconds != null ? g_CvarExpeditionSeconds.IntValue : 0;
    if (!g_RunActive || g_RenownMissionOver || !RenownExpeditionClockOn(IsRenownOneMissionRun(), GetRenownRunObjective(), seconds))
    {
        return;
    }
    if (CountRenownExpeditionMercs() == 0)
    {
        if (g_ExpMissionClockStarted)
        {
            RenownTrace("expedition_clock_reset", "empty");
            ResetRenownExpeditionMissionClock();
        }
        return;
    }
    if (!g_ExpMissionClockStarted)
    {
        if (!g_LiveWaveRunning)
        {
            return;
        }
        g_ExpMissionClockStarted = true;
        g_ExpMissionEndsAt = GetGameTime() + float(seconds);
        g_ExpMissionWarnedMinute = seconds <= 60;
        g_ExpMissionWarnedTen = seconds <= 10;
        RenownTrace("expedition_clock_start", "seconds=%d", seconds);
        RenownChatAll("Hold out {value}%d:%02d{reset}, then every haul is banked", seconds / 60, seconds % 60);
    }
    int left = GetRenownExpeditionMissionSecondsLeft();
    if (!g_ExpMissionWarnedMinute && left <= 60)
    {
        g_ExpMissionWarnedMinute = true;
        EmitSoundToAll(RENOWN_OBJECTIVE_SOUND_MINUTE);
        RenownChatAll("{value}One minute left{reset} in the Expedition");
    }
    if (!g_ExpMissionWarnedTen && left <= 10)
    {
        g_ExpMissionWarnedTen = true;
        EmitSoundToAll(RENOWN_OBJECTIVE_SOUND_TEN);
        RenownChatAll("{value}Ten seconds left{reset} in the Expedition");
    }
    if (left <= 0)
    {
        WinRenownExpeditionMission(seconds);
    }
}

// "\nHold out 14:32" for the Threat line (exp_hud.inc) while the clock runs,
// else "".
void FormatRenownExpeditionMissionLine(char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    if (!g_ExpMissionClockStarted || g_RenownMissionOver)
    {
        return;
    }
    int left = GetRenownExpeditionMissionSecondsLeft();
    FormatEx(buffer, maxlen, "\nHold out %d:%02d", left / 60, left % 60);
}

// The mercs held out: the run is won and every haul is banked
// (extraction_run.inc).
void WinRenownExpeditionMission(int seconds)
{
    RenownTrace("expedition_clear", "seconds=%d mercs=%d", seconds, CountRenownExpeditionMercs());
    RenownChatAll("{value}Expedition complete{reset}, held out %d:%02d", seconds / 60, seconds % 60);
    ShowRenownAnnouncement("EXPEDITION COMPLETE\nYou held out\nThe robots lose this round");
    EndRenownRunAsWin("the mercs held out to the end of the Expedition");
}

#if defined RENOWN_TESTS
public void RenownTest_MissionEnd()
{
    AssertTrue("mission end: an Expedition ends", RenownRunEndsMission(true, RenownObjective_None));
    AssertTrue("mission end: a Raid ends", RenownRunEndsMission(true, RenownObjective_Raid));
    AssertTrue("mission end: an Escort ends", RenownRunEndsMission(true, RenownObjective_Escort));
    AssertFalse("mission end: a Gauntlet keeps its Spare Parts", RenownRunEndsMission(true, RenownObjective_Gauntlet));
    AssertFalse("mission end: a Mission plays to its last wave", RenownRunEndsMission(false, RenownObjective_None));
    AssertTrue("mission end: the Expedition has a clock", RenownExpeditionClockOn(true, RenownObjective_None, 1200));
    AssertFalse("mission end: 0 keeps it endless", RenownExpeditionClockOn(true, RenownObjective_None, 0));
    AssertFalse("mission end: a Raid keeps its own clock", RenownExpeditionClockOn(true, RenownObjective_Raid, 1200));
    AssertFalse("mission end: an Escort keeps its own clock", RenownExpeditionClockOn(true, RenownObjective_Escort, 1200));
    AssertTrue("mission end: a lost wave ends a Raid", RenownLostWaveEndsMission(true, RenownObjective_Raid));
    AssertTrue("mission end: a lost wave ends an Escort", RenownLostWaveEndsMission(true, RenownObjective_Escort));
    AssertFalse("mission end: an Expedition plays a lost batch again", RenownLostWaveEndsMission(true, RenownObjective_None));
    AssertFalse("mission end: a Gauntlet spends a Spare Part", RenownLostWaveEndsMission(false, RenownObjective_Gauntlet));
    AssertTrue("mission end: a ready waits", RenownMissionOverHoldsReady(true, true, false));
    AssertFalse("mission end: an un-ready goes through", RenownMissionOverHoldsReady(true, false, true));
    AssertFalse("mission end: a ready during the mission goes through", RenownMissionOverHoldsReady(false, true, false));
    AssertTrue("mission end: a lost wave after the end opens no run", RenownMissionOverEventKeepsRunClosed("mvm_wave_failed"));
    AssertTrue("mission end: a wave start after the end opens no run", RenownMissionOverEventKeepsRunClosed("mvm_begin_wave"));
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
