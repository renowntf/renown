#if defined _RENOWN_INVASION_WAVE_TIME_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_WAVE_TIME_INCLUDED

// How long each Invasion wave took (renowntf/renown#9): on the screen and in
// chat for everyone when the wave is won or lost. The run timer's clock says
// it in Missions, Blitz and Elite Ops, and does not run in Invasion.
// Included from aot_side.inc.
//
// The time ends with the wave, not with TF2's round restart after a lost one:
// mvm_wave_failed only comes then, seconds later. AOT loses an Attack wave
// with a round win for BLU, the humans' own team (aot/attack_timer.inc), so
// a BLU win is a lost wave here too, as everywhere in Mann vs. Machine.
//
// Log line: Renown: Invasion wave <n> on <map> <cleared in|lost after> <time>

ConVar g_CvarInvasionWaveTime;

// The wave in play and when it started; 0.0 while none is timed.
int g_InvasionTimedWave;
float g_InvasionWaveStartedAt;

void InitRenownInvasionWaveTime()
{
    g_CvarInvasionWaveTime = CreateConVar("renown_invasion_wave_time", "1", "Tell everyone how long each Invasion wave took when it is won or lost (0: say nothing)", _, true, 0.0, true, 1.0);
    HookEventEx("mvm_wave_complete", Event_RenownInvasionWaveWon, EventHookMode_PostNoCopy);
    HookEventEx("mvm_mission_complete", Event_RenownInvasionWaveWon, EventHookMode_PostNoCopy);
    HookEventEx("teamplay_round_win", Event_RenownInvasionRoundWin, EventHookMode_Post);
    HookEventEx("mvm_wave_failed", Event_RenownInvasionWaveReset, EventHookMode_PostNoCopy);
}

// An Attack mission whose waves the run timer does not show.
bool IsRenownInvasionWaveTimed()
{
    char track[16];
    return IsRenownAotAttack() && !ResolveRenownTimerTrack(track, sizeof(track));
}

// Every wave start (events_waves.inc). A wave reported twice keeps its time.
void StartRenownInvasionWaveTime(int wave)
{
    if (!IsRenownInvasionWaveTimed())
    {
        DropRenownInvasionWaveTime();
        return;
    }
    if (g_InvasionWaveStartedAt > 0.0 && g_InvasionTimedWave == wave)
    {
        return;
    }
    g_InvasionTimedWave = wave;
    g_InvasionWaveStartedAt = GetEngineTime();
}

// The wave is over without an end: the mission was reset or the map changes.
void DropRenownInvasionWaveTime()
{
    g_InvasionTimedWave = 0;
    g_InvasionWaveStartedAt = 0.0;
}

public void Event_RenownInvasionWaveWon(Event event, const char[] name, bool dontBroadcast)
{
    EndRenownInvasionWaveTime(true);
}

public void Event_RenownInvasionRoundWin(Event event, const char[] name, bool dontBroadcast)
{
    if (event.GetInt("team") == view_as<int>(TFTeam_Blue))
    {
        EndRenownInvasionWaveTime(false);
    }
}

public void Event_RenownInvasionWaveReset(Event event, const char[] name, bool dontBroadcast)
{
    DropRenownInvasionWaveTime();
}

// Once per wave: true when the time was told.
bool EndRenownInvasionWaveTime(bool won)
{
    if (g_InvasionWaveStartedAt <= 0.0)
    {
        return false;
    }
    int wave = g_InvasionTimedWave;
    int ms = RoundToFloor((GetEngineTime() - g_InvasionWaveStartedAt) * 1000.0);
    DropRenownInvasionWaveTime();
    if (!g_CvarInvasionWaveTime.BoolValue || !IsRenownInvasionWaveTimed())
    {
        return false;
    }
    char time[24], line[64];
    FormatRenownRunTime(ms, time, sizeof(time));
    FormatRenownInvasionWaveLine(won, wave, time, line, sizeof(line));
    PrintCenterTextAll("%s", line);
    RenownChatAll("Wave {value}%d{reset} %s {value}%s", wave, won ? "cleared in" : "lost after", time);
    LogMessage("Renown: Invasion wave %d on %s %s %s", wave, g_CurrentMap, won ? "cleared in" : "lost after", time);
    return true;
}

// "Wave 3 cleared in 3:12.480", "Wave 3 lost after 3:12.480".
void FormatRenownInvasionWaveLine(bool won, int wave, const char[] time, char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "Wave %d %s %s", wave, won ? "cleared in" : "lost after", time);
}
