#if defined _RENOWN_PLAYLIST_ROTATION_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_ROTATION_INCLUDED

// Playlists: moving on to the next map.
// Included from playlist.inc.

// ---- Rotation ---------------------------------------------------------------

// A Mission was completed, a Raid or Escort ended (won or lost,
// mission_end.inc), or an empty Expedition run ended: move on to the next map.
void OnRenownPlaylistRunEnded()
{
    // A workshop mission that was won gives the server back first.
    OnRenownPlayerMissionRunEnded();
    if (GetConfiguredRenownPlaylist() >= 0)
    {
        BeginRenownPlaylistRotation(Rotation_RunEnd, true);
    }
}

// When a scheduled change loads the next map (engine time); the line
// after a Raid or an Escort counts down to it (mission_end.inc).
float g_PlaylistChangeAt;

float GetRenownPlaylistChangeAt()
{
    return g_PlaylistRotationStage == Rotation_Scheduled ? g_PlaylistChangeAt : 0.0;
}

// No move to the next map is under way.
bool IsRenownPlaylistRotationIdle()
{
    return g_PlaylistRotationStage == Rotation_Idle;
}

// How long a finished run waits before the next map.
float GetRenownPlaylistRotateDelay()
{
    return g_CvarPlaylistRotateDelay != null ? GetConVarFloat(g_CvarPlaylistRotateDelay) : 25.0;
}

void BeginRenownPlaylistRotation(RenownRotationReason reason, bool refresh)
{
    if (g_PlaylistRotationStage != Rotation_Idle)
    {
        return;
    }
    if (reason == Rotation_Empty)
    {
        if (GetEngineTime() < g_PlaylistNextEmptyRotationAt)
        {
            return;
        }
        if (g_PlaylistBlindChanges >= RENOWN_PLAYLIST_MAX_BLIND_CHANGES)
        {
            if (!g_PlaylistBlindWarned)
            {
                g_PlaylistBlindWarned = true;
                LogError("Renown playlist: the last %d maps were all outside the playlist window. Staying on %s instead of changing again; check the schedule and the installed maps.", RENOWN_PLAYLIST_MAX_BLIND_CHANGES, g_CurrentMap);
            }
            return;
        }
        g_PlaylistNextEmptyRotationAt = GetEngineTime() + RENOWN_PLAYLIST_EMPTY_COOLDOWN;
    }
    g_PlaylistRotationStage = Rotation_Fetching;
    g_PlaylistRotationReason = reason;
    g_PlaylistFreshValid = false;
    if (refresh && RequestRenownPlaylistState(PlaylistFetch_Rotation))
    {
        CreateTimer(RENOWN_PLAYLIST_FETCH_FALLBACK, Timer_RenownPlaylistRotationFallback, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
        return;
    }
    FinishRenownPlaylistRotation();
}

public Action Timer_RenownPlaylistRotationFallback(Handle timer, any serial)
{
    // The fresh answer did not arrive in time; go with what this map knows.
    if (serial == g_PlaylistSerial && g_PlaylistRotationStage == Rotation_Fetching)
    {
        FinishRenownPlaylistRotation();
    }
    return Plugin_Stop;
}

void FinishRenownPlaylistRotation()
{
    if (g_PlaylistRotationStage != Rotation_Fetching)
    {
        return;
    }
    char map[PLATFORM_MAX_PATH], popfile[RENOWN_MAX_RUN_MISSION], title[RENOWN_PLAYLIST_TITLE_LENGTH];
    // The AOT side the map loads for; empty keeps the running one on a reload.
    char aotSide[RENOWN_AOT_SIDE_LENGTH];
    RenownRotationReason reason = g_PlaylistRotationReason;
    if (reason == Rotation_AdminOff)
    {
        strcopy(map, sizeof(map), g_CurrentMap);
        popfile[0] = '\0';
        strcopy(title, sizeof(title), g_CurrentMap);
    }
    else if (reason == Rotation_Admin)
    {
        if (g_PlaylistFreshValid && g_PlaylistFresh.inWindow)
        {
            // This map is in the new playlist's window: reload it so the
            // playlist's rules apply from a clean start.
            strcopy(map, sizeof(map), g_CurrentMap);
            strcopy(popfile, sizeof(popfile), g_PlaylistFresh.popfile);
            strcopy(aotSide, sizeof(aotSide), g_PlaylistFresh.aotSide);
            strcopy(title, sizeof(title), g_PlaylistFresh.title[0] != '\0' ? g_PlaylistFresh.title : g_CurrentMap);
        }
        else if (g_PlaylistFreshValid && g_PlaylistFresh.nextMap[0] != '\0')
        {
            strcopy(map, sizeof(map), g_PlaylistFresh.nextMap);
            strcopy(popfile, sizeof(popfile), g_PlaylistFresh.nextPopfile);
            strcopy(aotSide, sizeof(aotSide), g_PlaylistFresh.nextAotSide);
            strcopy(title, sizeof(title), g_PlaylistFresh.nextTitle);
        }
        else
        {
            // No answer: reload, and the map start asks again.
            strcopy(map, sizeof(map), g_CurrentMap);
            popfile[0] = '\0';
            strcopy(title, sizeof(title), g_CurrentMap);
        }
    }
    else
    {
        if (g_PlaylistFreshValid)
        {
            if (g_PlaylistActive)
            {
                CopyRenownPlaylistSchedule(g_Playlist, g_PlaylistFresh);
            }
            strcopy(map, sizeof(map), g_PlaylistFresh.nextMap);
            strcopy(popfile, sizeof(popfile), g_PlaylistFresh.nextPopfile);
            strcopy(aotSide, sizeof(aotSide), g_PlaylistFresh.nextAotSide);
            strcopy(title, sizeof(title), g_PlaylistFresh.nextTitle);
        }
        else if (g_PlaylistActive)
        {
            strcopy(map, sizeof(map), g_Playlist.nextMap);
            strcopy(popfile, sizeof(popfile), g_Playlist.nextPopfile);
            strcopy(aotSide, sizeof(aotSide), g_Playlist.nextAotSide);
            strcopy(title, sizeof(title), g_Playlist.nextTitle);
        }
        else
        {
            map[0] = '\0';
        }
    }

    if (map[0] == '\0')
    {
        // Nothing is known about the next map, so keep playing this one.
        g_PlaylistRotationStage = Rotation_Idle;
        return;
    }
    char level[PLATFORM_MAX_PATH], workshopId[RENOWN_WORKSHOP_ID_LENGTH];
    GetRenownPlaylistWorkshopId(map, workshopId, sizeof(workshopId));
    if (!IsRenownSafeMapName(map) || !GetRenownLevelName(map, workshopId, level, sizeof(level)))
    {
        if (!StrEqual(map, g_PlaylistMissingMapLogged))
        {
            strcopy(g_PlaylistMissingMapLogged, sizeof(g_PlaylistMissingMapLogged), map);
            LogError("Renown playlist wants map %s, which is not installed on this server. Staying on %s.", map, g_CurrentMap);
        }
        g_PlaylistRotationStage = Rotation_Idle;
        return;
    }

    float delay = RENOWN_PLAYLIST_ADMIN_DELAY;
    if (reason == Rotation_RunEnd)
    {
        delay = GetConVarFloat(g_CvarPlaylistRotateDelay);
    }
    else if (reason == Rotation_Empty)
    {
        delay = RENOWN_PLAYLIST_EMPTY_DELAY;
        g_PlaylistBlindChanges++;
    }
    strcopy(g_PlaylistPendingMap, sizeof(g_PlaylistPendingMap), map);
    strcopy(g_PlaylistPendingLevel, sizeof(g_PlaylistPendingLevel), level);
    strcopy(g_PlaylistPendingPopfile, sizeof(g_PlaylistPendingPopfile), popfile);
    strcopy(g_PlaylistPendingAotSide, sizeof(g_PlaylistPendingAotSide), aotSide);
    g_PlaylistRotationStage = Rotation_Scheduled;
    g_PlaylistChangeAt = GetEngineTime() + delay;
    CreateTimer(delay, Timer_RenownPlaylistChangeLevel, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);

    int seconds = RoundToNearest(delay);
    if (reason == Rotation_RunEnd)
    {
        // The queue hears at once that this mission is over, so it sends
        // nobody here for it.
        RequestRenownQueueHeartbeat();
        RenownChatAll("Next: {value}%s{reset} on %s in %d s", title, map, seconds);
        char announcement[192];
        FormatEx(announcement, sizeof(announcement), "NEXT UP\n%s\n%s in %d seconds", title, map, seconds);
        ShowRenownAnnouncement(announcement);
    }
    else if (reason == Rotation_Admin)
    {
        int configured = GetConfiguredRenownPlaylist();
        RenownChatAll("Playlist now {value}%s{reset}, new map in %d s", configured >= 0 ? g_RenownPlaylistLabels[configured] : "a new playlist", seconds);
    }
    else if (reason == Rotation_AdminOff)
    {
        RenownChatAll("Playlist off, reloading the map in %d s", seconds);
    }
    LogMessage("Renown playlist changes map to %s%s%s in %.0f seconds", map, popfile[0] != '\0' ? " with popfile " : "", popfile, delay);
}

public Action Timer_RenownPlaylistChangeLevel(Handle timer, any serial)
{
    if (serial != g_PlaylistSerial || g_PlaylistRotationStage != Rotation_Scheduled)
    {
        return Plugin_Stop;
    }
    // After a run, mercs still on their end screen keep the map a while
    // (end_screen.inc); look again in a second.
    if (g_PlaylistRotationReason == Rotation_RunEnd && RenownEndScreensHoldMap())
    {
        CreateTimer(1.0, Timer_RenownPlaylistChangeLevel, serial, TIMER_FLAG_NO_MAPCHANGE);
        return Plugin_Stop;
    }
    char level[PLATFORM_MAX_PATH];
    if (g_PlaylistPendingLevel[0] == '\0' || FindMap(g_PlaylistPendingLevel, level, sizeof(level)) == FindMap_NotFound)
    {
        g_PlaylistRotationStage = Rotation_Idle;
        return Plugin_Stop;
    }
    ForceChangeLevel(g_PlaylistPendingLevel, "Renown playlist rotation");
    return Plugin_Stop;
}

// ---- A run everybody left ----------------------------------------------------

// Defender Bots play a run on with nobody here, for hours, and the next merc
// landed in the middle of it (#1049). Once a wave of the run started and nobody
// has been here this long, the next map starts a new run. As long as
// renown_reconnect_grace, for an Expedition holds no seat.
#define RENOWN_ABANDONED_RUN_SECONDS 180.0

// Since when nobody is in the run (engine time), 0 while somebody is.
float g_AbandonedRunSince;
// The map that time is from.
int g_AbandonedRunSerial;

// Every playlist tick. left: nobody is here or on the way, and a wave started.
bool IsRenownRunAbandoned(bool left, float now)
{
    if (!left)
    {
        g_AbandonedRunSince = 0.0;
        return false;
    }
    if (g_AbandonedRunSince <= 0.0 || g_AbandonedRunSerial != g_PlaylistSerial)
    {
        g_AbandonedRunSince = now;
        g_AbandonedRunSerial = g_PlaylistSerial;
        return false;
    }
    return now - g_AbandonedRunSince >= RENOWN_ABANDONED_RUN_SECONDS;
}

public Action Timer_RenownPlaylistTick(Handle timer)
{
    if (IsRenownAotServerType())
    {
        // Attack on Teufort asks for orders on its own route (server_pool.inc).
        TickRenownAotPool();
        return Plugin_Continue;
    }
    // A workshop mission's map only waits for the next one: nothing starts on
    // it, for nothing on it counts (player_mission.inc).
    if (GetConfiguredRenownPlaylist() < 0 || IsRenownPlayerMissionMap() || g_PlaylistRotationStage != Rotation_Idle)
    {
        return Plugin_Continue;
    }
    bool empty = IsRenownPlaylistEmpty();
    if (!g_PlaylistActive)
    {
        // The map-start request failed. Ask again now and then, but only
        // while nobody is playing, so a late answer never changes a live run.
        if (empty && GetEngineTime() >= g_PlaylistNextRetryAt)
        {
            g_PlaylistNextRetryAt = GetEngineTime() + RENOWN_PLAYLIST_RETRY_SECONDS;
            RequestRenownPlaylistState(PlaylistFetch_MapStart);
        }
        return Plugin_Continue;
    }
    if (!g_PlaylistExpiryChecked && g_Playlist.windowEndsAt > 0 && GetTime() >= g_Playlist.windowEndsAt)
    {
        // The window ended. Ask whether this map is in the new one.
        g_PlaylistExpiryChecked = true;
        RequestRenownPlaylistState(PlaylistFetch_Refresh);
        return Plugin_Continue;
    }
    if (g_PlaylistOutOfWindow && empty)
    {
        BeginRenownPlaylistRotation(Rotation_Empty, true);
        return Plugin_Continue;
    }
#if !defined RENOWN_TESTS
    // Not in a test build: its live checks play waves with stand-ins only.
    if (IsRenownRunAbandoned(empty && g_RunWaveStarted && CountRenownInboundWaiting() == 0, GetEngineTime()))
    {
        // Counted anew, should there be no next map.
        g_AbandonedRunSince = 0.0;
        LogMessage("Renown run %s is over: nobody has been here for %.0f seconds", g_RunId, RENOWN_ABANDONED_RUN_SECONDS);
        BeginRenownPlaylistRotation(Rotation_Empty, true);
        return Plugin_Continue;
    }
#endif
    if (empty && CanRenownPlaylistTakeOrders())
    {
        // An empty server asks on every tick whether the queue ordered a
        // mission from it, or took it over for another playlist.
        RequestRenownPlaylistState(PlaylistFetch_Refresh);
    }
    return Plugin_Continue;
}

// Whether a new window kept this map but not what it runs: another mission,
// other modifiers or another XP multiplier.
bool HasRenownPlaylistMoved(RenownPlaylistSnapshot answer)
{
    if (IsRenownAotOtherSide(answer.aotSide))
    {
        // A side is set before its map loads (aot_side.inc).
        return false;
    }
    if (!StrEqual(g_Playlist.popfile, answer.popfile, false))
    {
        char loaded[RENOWN_MAX_RUN_MISSION];
        GetRenownPlaylistQueryPopfile(loaded, sizeof(loaded));
        return IsRenownPlaylistMissionGone(g_Playlist.popfile, answer.popfile, loaded);
    }
    return g_Playlist.expedition != answer.expedition
        || g_Playlist.startWave != answer.startWave
        || g_Playlist.objective != answer.objective
        || g_Playlist.askedModifierBits != answer.askedModifierBits
        || g_Playlist.xpMultiplier != answer.xpMultiplier;
}

// The mission the server was told to run did load and the answer names another
// one. While it still loads the API only knows the map, so its answer may name
// the map's other mission.
bool IsRenownPlaylistMissionGone(const char[] told, const char[] named, const char[] loaded)
{
    return named[0] != '\0' && !StrEqual(told, named, false) && (told[0] == '\0' || StrEqual(told, loaded, false));
}

void HandleRenownPlaylistRefresh(RenownPlaylistSnapshot snapshot)
{
    if (!g_PlaylistActive)
    {
        return;
    }
    CopyRenownPlaylistSchedule(g_Playlist, snapshot);
    if (snapshot.inWindow)
    {
        // This map is in the new window too; check again when that one ends.
        g_PlaylistExpiryChecked = false;
        if (IsRenownPlaylistEmpty() && !IsRenownMvmWaveRunning() && HasRenownPlaylistMoved(snapshot))
        {
            LogMessage("Renown playlist %s changed for %s while nobody is on: it starts over with the new answer", g_RenownPlaylistIds[snapshot.playlist], g_CurrentMap);
            ApplyRenownPlaylistMapStart(snapshot);
        }
        return;
    }
    bool announce = !g_PlaylistOutOfWindow;
    g_PlaylistOutOfWindow = true;
    PrepareRenownPlaylistNextMap(snapshot);
    if (IsRenownPlaylistEmpty())
    {
        BeginRenownPlaylistRotation(Rotation_Empty, false);
    }
    else if (announce)
    {
        RenownChatAll("After this run: {value}%s{reset} on %s", g_Playlist.nextTitle, g_Playlist.nextMap);
    }
}
