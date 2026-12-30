// Timed missions: run time formatting, which board this server is on, and the clock.
// Included from timer.inc.

// ---- Formatting (same output as formatRunTime and formatTimeDelta) --------

// 21:34.567, or 1:02:03.004 from an hour on. The HUD clock too.
void FormatRenownRunTime(int ms, char[] buffer, int maxlen)
{
    int total = ms < 0 ? 0 : ms;
    int millis = total % 1000;
    int seconds = (total / 1000) % 60;
    int minutes = (total / 60000) % 60;
    int hours = total / 3600000;
    if (hours > 0)
    {
        FormatEx(buffer, maxlen, "%d:%02d:%02d.%03d", hours, minutes, seconds, millis);
        return;
    }
    FormatEx(buffer, maxlen, "%d:%02d.%03d", minutes, seconds, millis);
}

// -0:01.234 is faster, +0:01.234 slower.
void FormatRenownTimeDelta(int ms, char[] buffer, int maxlen)
{
    if (ms == 0)
    {
        strcopy(buffer, maxlen, RENOWN_TIMER_EVEN_DELTA);
        return;
    }
    char time[24];
    FormatRenownRunTime(ms < 0 ? -ms : ms, time, sizeof(time));
    FormatEx(buffer, maxlen, "%s%s", ms < 0 ? "-" : "+", time);
}

// A delta in green when ahead and red when behind. The colors are only put
// in for chat; a console line gets the plain text.
void FormatRenownTimeDeltaChat(int ms, char[] buffer, int maxlen, bool colored)
{
    char delta[24];
    FormatRenownTimeDelta(ms, delta, sizeof(delta));
    if (!colored)
    {
        strcopy(buffer, maxlen, delta);
        return;
    }
    FormatEx(buffer, maxlen, "%s%s%s", ms < 0 ? RENOWN_CHAT_AHEAD : (ms > 0 ? RENOWN_CHAT_BEHIND : RENOWN_CHAT_VALUE), delta, RENOWN_CHAT_RESET);
}

void GetRenownTimerTrackLabel(const char[] track, char[] buffer, int maxlen)
{
    if (StrEqual(track, "blitz"))
    {
        strcopy(buffer, maxlen, "Blitz");
    }
    else if (StrEqual(track, "elite"))
    {
        strcopy(buffer, maxlen, "Elite Ops");
    }
    else
    {
        strcopy(buffer, maxlen, "Full mission");
    }
}

// " (Blitz)" after a mission name; nothing for the full mission.
void GetRenownTimerTrackSuffix(const char[] track, char[] buffer, int maxlen)
{
    if (StrEqual(track, "mission") || track[0] == '\0')
    {
        buffer[0] = '\0';
        return;
    }
    char label[24];
    GetRenownTimerTrackLabel(track, label, sizeof(label));
    FormatEx(buffer, maxlen, " (%s)", label);
}

// Only the web API answers use this.
stock void GetRenownTimerCategoryLabel(const char[] category, char[] buffer, int maxlen)
{
    if (StrEqual(category, "solo"))
    {
        strcopy(buffer, maxlen, "Solo");
    }
    else if (StrEqual(category, "duo"))
    {
        strcopy(buffer, maxlen, "Duo");
    }
    else if (StrEqual(category, "small"))
    {
        strcopy(buffer, maxlen, "3-4 mercs");
    }
    else if (StrEqual(category, "full"))
    {
        strcopy(buffer, maxlen, "5+ mercs");
    }
    else
    {
        strcopy(buffer, maxlen, "Any squad");
    }
}

// Rank titles are named after TF2 item qualities.
// Only the web API answers use this.
stock void GetRenownTimerTierLabel(const char[] tierId, char[] buffer, int maxlen)
{
    static const char ids[][] = { "collectors", "unusual", "strange", "genuine", "vintage", "unique", "normal" };
    static const char labels[][] = { "Collector's", "Unusual", "Strange", "Genuine", "Vintage", "Unique", "Normal" };
    for (int index = 0; index < sizeof(ids); index++)
    {
        if (StrEqual(tierId, ids[index], false))
        {
            strcopy(buffer, maxlen, labels[index]);
            return;
        }
    }
    strcopy(buffer, maxlen, "Normal");
}

// ---- Which board this server is on ----------------------------------------

// The track a run here is timed on, from the playlist. Expeditions, and
// anything that is not an MvM mission, are not timed. A playlist server that
// could not reach the schedule runs plain Missions rules from wave 1, which
// is the full mission track.
bool ResolveRenownTimerTrack(char[] track, int maxlen)
{
    // A workshop mission has no records (player_mission.inc).
    if (g_Mode == Mode_Expedition || !IsRenownMvmRuntime() || IsRenownPlayerMissionMap())
    {
        return false;
    }
    if (g_PlaylistActive)
    {
        if (StrEqual(g_RenownPlaylistIds[g_Playlist.playlist], "missions"))
        {
            strcopy(track, maxlen, "mission");
            return true;
        }
        if (StrEqual(g_RenownPlaylistIds[g_Playlist.playlist], "blitz"))
        {
            strcopy(track, maxlen, "blitz");
            return true;
        }
        if (StrEqual(g_RenownPlaylistIds[g_Playlist.playlist], "elite"))
        {
            strcopy(track, maxlen, "elite");
            return true;
        }
        return false;
    }
    strcopy(track, maxlen, "mission");
    return true;
}

bool ResolveRenownTimerMission(char[] mission, int maxlen)
{
    if (g_CurrentMission[0] != '\0')
    {
        strcopy(mission, maxlen, g_CurrentMission);
        return true;
    }
    ResolveRenownMission(mission, maxlen);
    SanitizeRunIdentifier(mission, maxlen);
    return mission[0] != '\0';
}

void GetRenownTimerTitle(char[] buffer, int maxlen)
{
    if (g_PlaylistActive && g_Playlist.title[0] != '\0')
    {
        strcopy(buffer, maxlen, g_Playlist.title);
    }
    else if (g_CurrentMission[0] != '\0')
    {
        strcopy(buffer, maxlen, g_CurrentMission);
    }
    else
    {
        strcopy(buffer, maxlen, g_CurrentMap);
    }
}

int GetRenownTimerStartWave()
{
    return g_RunStartWave > 1 ? g_RunStartWave : 1;
}

// The waves of the route, or 0 while TF2 has not published the wave count.
int ReadRenownTimerRouteWaves(int startWave)
{
    int total = ReadRenownMvmTotalWaves();
    if (total <= 0)
    {
        return 0;
    }
    int waves = total - startWave + 1;
    if (waves < 1)
    {
        return 0;
    }
    return waves > RENOWN_TIMER_MAX_SPLITS ? RENOWN_TIMER_MAX_SPLITS : waves;
}

// ---- The clock -------------------------------------------------------------

// Milliseconds of waves in play since the first wave started, read from the
// profiler. The profiler is restarted at once, and the part of a millisecond
// left over is carried, so splits never drift.
int SampleRenownTimerMs()
{
    g_TimerProfiler.Stop();
    float part = g_TimerProfiler.Time * 1000.0 + g_TimerCarryMs;
    g_TimerProfiler.Start();
    g_TimerSampledAt = GetEngineTime();
    int whole = RoundToFloor(part);
    g_TimerElapsedMs += whole;
    g_TimerCarryMs = part - float(whole);
    return g_TimerElapsedMs;
}

// A wave starts after a break: the profiler starts over from now, so the
// time since the last split (the break) is never added. Start alone begins
// a new cycle (Stop would throw on a profiler that never ran).
void ResumeRenownTimerClock()
{
    g_TimerProfiler.Start();
    g_TimerSampledAt = GetEngineTime();
}

// For the screen: the last sample plus the engine time since, while a wave
// runs. Between waves the clock holds at the last split.
int GetRenownTimerLiveMs()
{
    if (!g_TimerWaveRunning)
    {
        return g_TimerElapsedMs;
    }
    int since = RoundToFloor((GetEngineTime() - g_TimerSampledAt) * 1000.0);
    return g_TimerElapsedMs + (since > 0 ? since : 0);
}

bool IsRenownTimerMerc(int client)
{
    return IsRenownLiveMerc(client) && !IsFakeClient(client);
}
