#if defined _RENOWN_PLAYER_MISSION_LOAD_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYER_MISSION_LOAD_INCLUDED

// A workshop order's map (player_mission.inc): the pause, the fetch, the
// check, TF2's load with its proof in the server log, and the way back to the
// playlist. At the end, a workshop mission loaded without an order. Included
// from gauntlet.inc, after player_mission.inc.

// ---- The map -----------------------------------------------------------------

// From RenownCheatsMapStart, before anything on the map can count.
void RenownPlayerMissionMapStart()
{
    g_PlayerMissionHere = false;
    g_PlayerMissionNamed = false;
    g_PlayerMissionTicks = 0;
    g_PlayerMissionStage = PlayerMissionStage_None;
    g_PlayerMissionSerial++;
    g_PlayerMissionFetches = 0;
    g_PlayerMissionWaves = 0;
    g_PlayerMissionProven = false;
    g_PlayerMissionMercSince = 0.0;
    // SourceMod closed the last map's timer. Every map has one.
    g_PlayerMissionTimer = CreateTimer(1.0, Timer_RenownPlayerMissionTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    char map[PLATFORM_MAX_PATH], keep[RENOWN_MAX_RUN_MISSION];
    if (g_PlayerMissionStep != PlayerMissionStep_None)
    {
        FormatRenownPlayerMissionName(g_PlayerMissionMap, g_PlayerMissionId, keep, sizeof(keep));
    }
    RemoveOldRenownPlayerMissions(keep);
    if (g_PlayerMissionStep == PlayerMissionStep_None)
    {
        return;
    }
    GetRenownMapName(map, sizeof(map));
    if (StrEqual(map, g_PlayerMissionMap, false))
    {
        g_PlayerMissionHere = true;
        if (g_PlayerMissionStep == PlayerMissionStep_Over)
        {
            // This plugin was reloaded while the map waited for the next one.
            g_PlayerMissionAt = GetEngineTime() + RENOWN_PLAYER_MISSION_WAIT;
        }
        return;
    }
    if (g_PlayerMissionStep == PlayerMissionStep_Go)
    {
        if (g_PlayerMissionChanges < RENOWN_PLAYER_MISSION_CHANGES)
        {
            // Another map change came first.
            ScheduleRenownPlayerMissionChange(2.0);
            return;
        }
        EndRenownPlayerMission("failed", "the server could not change to the map");
        return;
    }
    EndRenownPlayerMission("over", "the map was changed");
}

// From RenownPlaylistMapEnd: an order that is over ends with its map.
void RenownPlayerMissionMapEnd()
{
    if (g_PlayerMissionStep == PlayerMissionStep_Over)
    {
        SetRenownPlayerMissionStep(PlayerMissionStep_None);
    }
    g_PlayerMissionTimer = null;
    g_PlayerMissionStage = PlayerMissionStage_None;
}

// From RenownPlaylistConfigsExecuted, on every map.
void RenownPlayerMissionConfigsExecuted()
{
    if (!g_PlayerMissionHere || !IsRenownPlayerMissionHeld() || g_PlayerMissionStage != PlayerMissionStage_None)
    {
        return;
    }
    bool reloaded = g_PlayerMissionStep == PlayerMissionStep_Here;
    SetRenownPlayerMissionStep(PlayerMissionStep_Here);
    char name[RENOWN_MAX_RUN_MISSION], loaded[RENOWN_MAX_RUN_MISSION];
    FormatRenownPlayerMissionName(g_PlayerMissionMap, g_PlayerMissionId, name, sizeof(name));
    if (reloaded && ReadRenownMvmPopfile(loaded, sizeof(loaded)) && StrEqual(loaded, name, false))
    {
        // The plugin was reloaded in the middle of the run: TF2 plays it.
        g_PlayerMissionStage = PlayerMissionStage_Ready;
        g_PlayerMissionProven = true;
        return;
    }
    g_PlayerMissionStage = PlayerMissionStage_Wanted;
    g_PlayerMissionAt = GetEngineTime() + 1.0;
}

public Action Timer_RenownPlayerMissionTick(Handle timer)
{
    if (timer != g_PlayerMissionTimer)
    {
        return Plugin_Stop;
    }
    float now = GetEngineTime();
    if (!g_PlayerMissionHere)
    {
        WatchRenownLoadedMission(now);
        return Plugin_Continue;
    }
    if (g_PlayerMissionStep == PlayerMissionStep_Over)
    {
        TickRenownPlayerMissionLeave(now);
        return Plugin_Continue;
    }
    if (g_PlayerMissionEndWanted && !IsRenownMvmWaveRunning())
    {
        EndRenownPlayerMission("over", "Renown ended the run");
        return Plugin_Continue;
    }
    switch (g_PlayerMissionStage)
    {
        case PlayerMissionStage_Wanted:
        {
            if (now >= g_PlayerMissionAt)
            {
                AskRenownPlayerMission();
            }
        }
        case PlayerMissionStage_Asked:
        {
            if (now >= g_PlayerMissionAt)
            {
                RetryRenownPlayerMission(0, "the Renown API did not answer in time");
            }
        }
        case PlayerMissionStage_Loading, PlayerMissionStage_Ready:
        {
            TickRenownPlayerMissionLoad(now);
        }
    }
    return Plugin_Continue;
}

// ---- Fetching ----------------------------------------------------------------

void RetryRenownPlayerMission(int status, const char[] reason)
{
    g_PlayerMissionSerial++;
    if (!ShouldRenownRetryPlayerMission(status, g_PlayerMissionFetches))
    {
        EndRenownPlayerMission("failed", reason);
        return;
    }
    g_PlayerMissionStage = PlayerMissionStage_Wanted;
    g_PlayerMissionAt = GetEngineTime() + 5.0;
}

#if defined _ripext_included_
void AskRenownPlayerMission()
{
    char url[256], token[256], serverId[64], temp[PLATFORM_MAX_PATH];
    if (!GetRenownServerEndpoint("/server-workshop-mission", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        EndRenownPlayerMission("failed", "this server cannot ask the Renown API");
        return;
    }
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", FPERM_U_READ | FPERM_U_WRITE | FPERM_U_EXEC | FPERM_G_READ | FPERM_G_EXEC | FPERM_O_READ | FPERM_O_EXEC);
    }
    g_PlayerMissionSerial++;
    g_PlayerMissionFetches++;
    FormatRenownPlayerMissionTemp(g_PlayerMissionSerial, temp, sizeof(temp));
    HTTPRequest request = NewRenownServerRequest(url, token, false);
    request.SetHeader("Accept", "text/plain");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.AppendQueryParam("serverId", "%s", serverId);
    request.AppendQueryParam("order", "%s", g_PlayerMissionOrder);
    // Before the call: it can answer at once.
    g_PlayerMissionStage = PlayerMissionStage_Asked;
    g_PlayerMissionAt = GetEngineTime() + RENOWN_PLAYER_MISSION_WAIT;
    request.DownloadFile(temp, OnRenownPlayerMissionFetched, g_PlayerMissionSerial);
}

public void OnRenownPlayerMissionFetched(HTTPStatus status, any serial, const char[] error)
{
    char temp[PLATFORM_MAX_PATH];
    FormatRenownPlayerMissionTemp(serial, temp, sizeof(temp));
    if (serial == g_PlayerMissionSerial && g_PlayerMissionStage == PlayerMissionStage_Asked && IsRenownPlayerMissionHeld())
    {
        TakeRenownPlayerMissionFile(temp, view_as<int>(status), error);
    }
    if (FileExists(temp))
    {
        DeleteFile(temp);
    }
}
#else
void AskRenownPlayerMission()
{
    EndRenownPlayerMission("failed", "this plugin was built without REST in Pawn");
}
#endif

// The answer is in `temp`: checked, moved in place and loaded.
void TakeRenownPlayerMissionFile(const char[] temp, int status, const char[] error)
{
    char reason[96], name[RENOWN_MAX_RUN_MISSION];
    if (error[0] != '\0' || status != 200)
    {
        FormatEx(reason, sizeof(reason), "the Renown API sent no mission (HTTP %d)", status);
        RetryRenownPlayerMission(error[0] != '\0' ? 0 : status, reason);
        return;
    }
    if (!CheckRenownPlayerMissionFile(temp, g_PlayerMissionId, g_PlayerMissionMap, g_PlayerMissionWaves))
    {
        EndRenownPlayerMission("failed", "the mission's file is not whole");
        return;
    }
    if (!IsRenownMvmRuntime() || g_RenownAotRuntime || IsRenownMvmWaveRunning())
    {
        EndRenownPlayerMission("failed", "the server cannot load a mission now");
        return;
    }
    FormatRenownPlayerMissionName(g_PlayerMissionMap, g_PlayerMissionId, name, sizeof(name));
    if (!IsRenownSafePopfileName(name) || !MoveRenownGauntletMission(temp, name))
    {
        EndRenownPlayerMission("failed", "the mission's file could not be written");
        return;
    }
    // A missing #base file crashes the server on the next round start.
    if (!AOT_ArePopfileBasesPresent(name))
    {
        EndRenownPlayerMission("failed", "TF2's robot files are missing on this server");
        return;
    }
    g_PlayerMissionStage = PlayerMissionStage_Loading;
    g_PlayerMissionAt = GetEngineTime() + RENOWN_PLAYER_MISSION_LOAD;
    ServerCommand("tf_mvm_popfile %s", name);
}

// ---- Loaded ------------------------------------------------------------------

// TF2 names the mission as soon as it is set, and reads its waves when a
// round starts, which it does not do while nobody plays. So the server is
// ready once it is named, and the load is proven with the first merc.
void TickRenownPlayerMissionLoad(float now)
{
    char name[RENOWN_MAX_RUN_MISSION], loaded[RENOWN_MAX_RUN_MISSION];
    FormatRenownPlayerMissionName(g_PlayerMissionMap, g_PlayerMissionId, name, sizeof(name));
    bool named = ReadRenownMvmPopfile(loaded, sizeof(loaded)) && StrEqual(loaded, name, false);
    if (g_PlayerMissionStage == PlayerMissionStage_Loading)
    {
        if (named)
        {
            g_PlayerMissionStage = PlayerMissionStage_Ready;
            StartRenownRun();
            LogMessage("Renown set workshop mission %s on %s, ready for its party (order %s)", g_PlayerMissionId, g_CurrentMap, g_PlayerMissionOrder);
            RequestRenownQueueHeartbeat();
        }
        else if (now >= g_PlayerMissionAt)
        {
            EndRenownPlayerMission("failed", "TF2 did not take the mission");
        }
        return;
    }
    TellRenownPlayerMissionPause();
    if (!named)
    {
        // A vote or an admin changed the mission. TF2 can lose the name for a
        // moment at a round restart.
        if (loaded[0] != '\0' && !IsRenownMvmWaveRunning())
        {
            EndRenownPlayerMission("over", "another mission was loaded");
        }
        return;
    }
    if (g_PlayerMissionProven || !IsRenownGauntletMercHere())
    {
        g_PlayerMissionMercSince = 0.0;
        return;
    }
    if (g_PlayerMissionMercSince <= 0.0)
    {
        g_PlayerMissionMercSince = now;
        return;
    }
    int waves = ReadRenownMvmTotalWaves();
    if (waves == g_PlayerMissionWaves && now >= g_PlayerMissionMercSince + 3.0)
    {
        g_PlayerMissionProven = true;
        LogMessage("Renown loaded workshop mission %s on %s: TF2 plays %s.pop, %d waves (order %s)", g_PlayerMissionId, g_CurrentMap, loaded, waves, g_PlayerMissionOrder);
        RenownTrace("player_mission_loaded", "id=%s map=%s waves=%d order=%s", g_PlayerMissionId, g_CurrentMap, waves, g_PlayerMissionOrder);
        return;
    }
    if (now >= g_PlayerMissionMercSince + RENOWN_PLAYER_MISSION_PROOF && !IsRenownMvmWaveRunning())
    {
        LogError("Renown workshop mission %s on %s: TF2 plays %d waves, the mission has %d", g_PlayerMissionId, g_CurrentMap, waves, g_PlayerMissionWaves);
        EndRenownPlayerMission("failed", "TF2 did not load the mission");
    }
}

// Each merc hears once a map that nothing counts (cheats_guard.inc).
void TellRenownPlayerMissionPause()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && GetClientTeam(client) == RenownMercTeam())
        {
            TellRenownProgressPaused(client);
        }
    }
}

// ---- The end -----------------------------------------------------------------

// From OnRenownPlaylistRunEnded: the mission was won.
void OnRenownPlayerMissionRunEnded()
{
    if (g_PlayerMissionHere && IsRenownPlayerMissionHeld())
    {
        EndRenownPlayerMission("over", "");
    }
}

// The API hears it with the next heartbeat, sent early.
void DoneRenownPlayerMission(const char[] order, const char[] state, const char[] reason)
{
    strcopy(g_PlayerMissionDoneOrder, sizeof(g_PlayerMissionDoneOrder), order);
    strcopy(g_PlayerMissionDoneState, sizeof(g_PlayerMissionDoneState), state);
    strcopy(g_PlayerMissionDoneReason, sizeof(g_PlayerMissionDoneReason), reason);
    g_PlayerMissionDoneUnheard = true;
    // Any heartbeat sent from here on tells it.
    g_PlayerMissionDoneAt = g_HeartbeatSequence;
    RenownTrace("player_mission_done", "order=%s state=%s reason=%s", order, state, reason);
    LogMessage("Renown workshop order %s is done: %s%s%s", order, state, reason[0] != '\0' ? ", " : "", reason);
    // A second later: at a map start the mission's name is still the last
    // map's.
    CreateTimer(1.0, Timer_RenownPlayerMissionTell);
}

public Action Timer_RenownPlayerMissionTell(Handle timer)
{
    RequestRenownQueueHeartbeat();
    return Plugin_Stop;
}

// Done with the held order. On its map the server goes back to its playlist,
// or reloads the map when there is none, so progress counts again.
void EndRenownPlayerMission(const char[] state, const char[] reason)
{
    if (!IsRenownPlayerMissionHeld())
    {
        return;
    }
    g_PlayerMissionSerial++;
    g_PlayerMissionEndWanted = false;
    g_PlayerMissionStage = PlayerMissionStage_None;
    SetRenownPlayerMissionStep(g_PlayerMissionHere ? PlayerMissionStep_Over : PlayerMissionStep_None);
    DoneRenownPlayerMission(g_PlayerMissionOrder, state, reason);
    if (StrEqual(state, "failed") && CountRenownPlaylistHumans() > 0)
    {
        RenownChatAll("{error}The workshop mission did not start:{reset} %s", reason);
    }
    if (!g_PlayerMissionHere)
    {
        return;
    }
    g_PlayerMissionAt = GetEngineTime() + GetRenownPlaylistRotateDelay() + 35.0;
    if (GetConfiguredRenownPlaylist() >= 0)
    {
        BeginRenownPlaylistRotation(Rotation_RunEnd, true);
    }
}

// The way out when no playlist changes the map.
void TickRenownPlayerMissionLeave(float now)
{
    if (now < g_PlayerMissionAt || !IsRenownPlaylistRotationIdle() || IsRenownMvmWaveRunning())
    {
        return;
    }
    g_PlayerMissionAt = now + 30.0;
    char level[PLATFORM_MAX_PATH];
    if (GetRenownLevelName(g_CurrentMap, "", level, sizeof(level)))
    {
        ForceChangeLevel(level, "Renown workshop mission is over");
    }
}

// ---- Loaded without an order (renowntf/renown#890) ---------------------------

// Every second on a map without an order.
void WatchRenownLoadedMission(float now)
{
    if (g_PlayerMissionNamed)
    {
        TellRenownPlayerMissionPause();
        // Nobody is left: the map starts again with its own mission.
        if (!IsRenownPlayerMissionHeld() && IsRenownPlaylistEmpty())
        {
            TickRenownPlayerMissionLeave(now);
        }
        return;
    }
    g_PlayerMissionTicks++;
    if (g_PlayerMissionTicks > RENOWN_PLAYER_MISSION_SETTLE && IsRenownGauntletMercHere())
    {
        CheckRenownLoadedMission();
    }
}

// Also from BeginRenownWave, before the wave can pay.
void CheckRenownLoadedMission()
{
    char loaded[RENOWN_MAX_RUN_MISSION];
    if (ReadRenownMvmPopfile(loaded, sizeof(loaded)))
    {
        NoteRenownLoadedMission(loaded);
    }
}

// `name` is the mission TF2 plays. A workshop mission pauses the map until the
// next one, also when another mission is loaded after it.
void NoteRenownLoadedMission(const char[] name)
{
    if (IsRenownPlayerMissionMap() || !IsRenownPlayerMissionName(name))
    {
        return;
    }
    VoidRenownTimer("a workshop mission was loaded", false);
    if (!g_RenownProgressPaused)
    {
        // Before the pause: nothing is saved or sent once it is on.
        KeepRenownProgressSoFar();
    }
    g_PlayerMissionNamed = true;
    g_RenownProgressPaused = true;
    g_PlayerMissionAt = GetEngineTime() + 30.0;
    LogMessage("Renown: workshop mission %s was loaded on %s without an order; no progress counts until the next map", name, g_CurrentMap);
    TellRenownPlayerMissionPause();
}

// What the mercs earned on this map up to now is paid, saved and sent, under
// the mission it was earned on.
void KeepRenownProgressSoFar()
{
    SendAllRenownRobotReports();
    BankRenownLateHeadSacks();
    if (g_RunActive && g_RunWaveStarted && g_Mode != Mode_Expedition)
    {
        // Each merc's row of the run, then a save and a sync.
        RestartRenownRun();
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !g_StateLoaded[client])
        {
            continue;
        }
        if (g_RunActive && g_Mode == Mode_Expedition)
        {
            // Their session ends here; this saves and syncs too.
            RecordRenownLeavingExpeditionMerc(client);
            continue;
        }
        if (g_RunActive)
        {
            BankRenownLeavingMerc(client);
        }
        SavePlayerState(client);
        SyncPlayer(client);
    }
}
