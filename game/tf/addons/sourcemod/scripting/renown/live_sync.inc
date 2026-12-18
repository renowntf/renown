#if defined _RENOWN_LIVE_SYNC_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_SYNC_INCLUDED

// Live match: sending the live state to the API and reading its answer.
// Included from live.inc.

// The wave the match is on, counted from 1, as the live report and the radar
// send it: the games own count on a Mann vs. Machine map, Renowns
// elsewhere, and the last cleared wave once the mission is won.
int GetRenownLiveWave(bool mvm)
{
    int wave = mvm ? ReadRenownMvmCurrentWave() : 0;
    if (wave < 1)
    {
        wave = g_Wave;
    }
    if (g_LiveOutcome == RENOWN_LIVE_OUTCOME_WON && g_LiveClearedWave > 0)
    {
        wave = g_LiveClearedWave;
    }
    return wave < 1 ? 1 : wave;
}

void SyncRenownLiveMatch()
{
#if defined _ripext_included_
    int now = GetTime();
    // One report at a time (live_presence.inc).
    if (now < g_LiveMutedUntil || IsRenownLiveReportOpen(g_LiveSentAt, now))
    {
        return;
    }
    char url[256], token[256], serverId[64], publicAddress[128], map[PLATFORM_MAX_PATH];
    if (!GetRenownServerEndpoint("/server-live", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    GetConVarString(g_CvarPublicAddress, publicAddress, sizeof(publicAddress));
    GetRenownMapName(map, sizeof(map));

    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        // A merc still on the team screen or in spectator counts too.
        if (IsRenownLivePresent(client))
        {
            humans++;
        }
    }
    // An empty server says so once, so the website drops the match at once,
    // and then stays silent.
    if (humans == 0 && !g_LiveOccupied)
    {
        return;
    }
    if (humans > 0 && !g_LiveOccupied)
    {
        // The match starts for the website when the first merc arrives, not
        // when the map loaded.
        g_LiveStartedUnix = now;
        g_LivePlayedSeconds = 0;
    }
    g_LiveOccupied = humans > 0;
    if (g_LiveStartedUnix <= 0 || g_LiveStartedUnix > now)
    {
        g_LiveStartedUnix = now;
    }

    bool mvm = IsRenownMvmRuntime();
    bool running = IsRenownLiveWaveRunning();
    char phase[8];
    if (g_LiveOutcome == RENOWN_LIVE_OUTCOME_WON)
    {
        strcopy(phase, sizeof(phase), "won");
    }
    else if (IsRenownLiveLostShown(now))
    {
        strcopy(phase, sizeof(phase), "lost");
    }
    else
    {
        strcopy(phase, sizeof(phase), running ? "wave" : "setup");
    }

    int wave = GetRenownLiveWave(mvm);
    bool won = g_LiveOutcome == RENOWN_LIVE_OUTCOME_WON;
    // A mission that was reset to an earlier wave has not cleared the later
    // ones any more.
    int cleared = g_LiveClearedWave;
    if (!won && cleared > wave - 1)
    {
        cleared = wave - 1;
    }
    if (cleared > RENOWN_MAX_WAVE_RECORDS)
    {
        cleared = RENOWN_MAX_WAVE_RECORDS;
    }

    char syncedAt[32], startedAt[32];
    FormatRenownIsoTime(now, syncedAt, sizeof(syncedAt));
    FormatRenownIsoTime(g_LiveStartedUnix, startedAt, sizeof(startedAt));

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("label", serverId);
    payload.SetString("connectAddress", publicAddress);
    payload.SetString("map", map);
    payload.SetString("mode", GetModeName());
    payload.SetString("missionId", g_CurrentMission);
    AddRenownAotSide(payload);
    payload.SetString("runId", g_RunId);
    payload.SetString("phase", phase);
    payload.SetString("syncedAt", syncedAt);
    payload.SetString("startedAt", startedAt);
    // The website's timer: play time only (TickRenownLivePlayTime).
    payload.SetInt("playedSeconds", g_LivePlayedSeconds);
    payload.SetInt("maxPlayers", GetConVarInt(g_CvarMvmMaxConnectedPlayers));
    payload.SetInt("wave", wave);
    // Between waves: when TF2's start timer runs out (live_ready.inc).
    AddRenownLiveStart(payload, ReadRenownLiveStartUnix());
    payload.SetInt("ducksEarned", g_RunDucks);
    char playlistId[32];
    if (GetConfiguredRenownPlaylistId(playlistId, sizeof(playlistId)))
    {
        payload.SetString("playlistId", playlistId);
    }
    // An Expedition has no last wave.
    if (mvm && g_Mode != Mode_Expedition)
    {
        int waves = ReadRenownMvmTotalWaves();
        if (waves > 0)
        {
            payload.SetInt("waves", waves);
        }
    }
    int robotsLeft, robotsTotal;
    if (mvm && !won && ReadRenownLiveRobots(robotsLeft, robotsTotal))
    {
        payload.SetInt("robotsLeft", robotsLeft);
        payload.SetInt("robotsTotal", robotsTotal);
    }
    // Expeditions: is the way out open, and if not, how far off it is.
    if (IsRenownExtractionActive())
    {
        JSONObject extraction = new JSONObject();
        extraction.SetBool("open", IsRenownExtractionOpen());
        extraction.SetInt("inWaves", GetRenownExtractionWavesLeft());
        if (IsRenownExtractionOpen())
        {
            char closesAt[32];
            FormatRenownIsoTime(now + GetRenownExtractionSecondsLeft(), closesAt, sizeof(closesAt));
            extraction.SetString("closesAt", closesAt);
        }
        payload.Set("extraction", extraction);
        delete extraction;
    }
    JSONArray waveStars = new JSONArray();
    for (int index = 0; index < cleared; index++)
    {
        waveStars.PushInt(g_WaveStars[index]);
    }
    payload.Set("waveStars", waveStars);
    delete waveStars;

    int resource = GetPlayerResourceEntity();
    JSONArray players = new JSONArray();
    // Mercs first, those still joining among them, then the bots that fill
    // the team.
    for (int pass = 0; pass < 2 && humans > 0; pass++)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            bool bot = pass == 1;
            if (bot ? !(IsRenownLiveMerc(client) && IsFakeClient(client)) : !IsRenownLivePresent(client))
            {
                continue;
            }
            JSONObject player = bot || IsRenownLiveMerc(client) ? BuildRenownLivePlayer(client, bot, resource) : BuildRenownLiveJoiner(client);
            players.Push(player);
            delete player;
        }
    }
    payload.Set("players", players);
    delete players;

    SendRenownLiveReport(payload, url, token);
    g_LiveReadyPending = false;
#endif
}

#if defined _ripext_included_
// The last live report, kept until the API takes it: through an API restart
// (a deploy) it goes again, the outcome of a match with it, instead of being
// lost (#265). A newer report takes its place.
JSONObject g_LiveUnsent;
int g_LiveUnsentSerial;
RenownApiOutage g_LiveOutage;
bool g_LiveResendQueued;

void SendRenownLiveReport(JSONObject payload, const char[] url, const char[] token)
{
    if (payload != g_LiveUnsent)
    {
        delete g_LiveUnsent;
        g_LiveUnsent = payload;
    }
    g_LiveUnsentSerial++;
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(payload, OnRenownLiveResponse, g_LiveUnsentSerial);
    g_LiveSentAt = GetTime();
}

// Not on the map: a report of a match that just ended goes on the next one.
void ResendRenownLiveReportSoon()
{
    if (g_LiveResendQueued)
    {
        return;
    }
    g_LiveResendQueued = true;
    CreateTimer(GetRenownApiRetryDelay(g_LiveOutage), Timer_RenownLiveResend);
}

public Action Timer_RenownLiveResend(Handle timer)
{
    g_LiveResendQueued = false;
    char url[256], token[256], serverId[64];
    // A report on its way answers for itself.
    if (g_LiveUnsent == null || IsRenownLiveReportOpen(g_LiveSentAt, GetTime())
        || !GetRenownServerEndpoint("/server-live", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return Plugin_Stop;
    }
    SendRenownLiveReport(g_LiveUnsent, url, token);
    return Plugin_Stop;
}
#endif

#if defined _ripext_included_
// One player of the live report: who they are, the scoreboard numbers
// (or what this plugin counted when the scoreboard has none) and, for a
// merc whose state is loaded, XP, haul and contracts since joining the run.
JSONObject BuildRenownLivePlayer(int client, bool bot, int resource)
{
    bool loaded = !bot && g_StateLoaded[client];
    if (loaded)
    {
        EnsureRenownLiveBaseline(client);
    }
    JSONObject player = new JSONObject();
    player.SetInt("uid", GetClientUserId(client));
    player.SetBool("bot", bot);
    char name[MAX_NAME_LENGTH];
    if (GetClientName(client, name, sizeof(name)))
    {
        // A name that is not valid UTF-8 is left out, and the API
        // shows a stand-in.
        player.SetString("name", name);
    }
    char steamId[32];
    if (!bot && GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        player.SetString("steamId", steamId);
    }
    char classId[16];
    if (GetRenownClassId(client, classId, sizeof(classId)))
    {
        player.SetString("classId", classId);
    }
    player.SetBool("alive", IsPlayerAlive(client));
    AddRenownLiveReady(player, IsRenownLiveReadyShown(), bot, IsRenownMercReady(client));

    int damage = ReadRenownLiveScore(resource, "m_iDamage", client);
    int tankDamage = ReadRenownLiveScore(resource, "m_iDamageBoss", client);
    int healing = ReadRenownLiveScore(resource, "m_iHealing", client);
    int credits = ReadRenownLiveScore(resource, "m_iCurrencyCollected", client);
    // The Support column of the scoreboard is these four together.
    int damageAssist = ReadRenownLiveScore(resource, "m_iDamageAssist", client);
    int healingAssist = ReadRenownLiveScore(resource, "m_iHealingAssist", client);
    int damageBlocked = ReadRenownLiveScore(resource, "m_iDamageBlocked", client);
    int bonusPoints = ReadRenownLiveScore(resource, "m_iBonusPoints", client);
    int support = NonNegativeRenownLive(damageAssist) + NonNegativeRenownLive(healingAssist) + NonNegativeRenownLive(damageBlocked) + NonNegativeRenownLive(bonusPoints) * 25;
    // Without the scoreboard numbers, fall back on what this plugin
    // counted since the merc joined the run.
    if (damage < 0) damage = loaded ? NonNegativeRenownLive(g_Stats[client][Stat_Damage] - g_LiveBaseStats[client][LiveBase_Damage]) : 0;
    if (tankDamage < 0) tankDamage = loaded ? NonNegativeRenownLive(g_Stats[client][Stat_BossDamage] - g_LiveBaseStats[client][LiveBase_TankDamage]) : 0;
    if (healing < 0) healing = loaded ? NonNegativeRenownLive(g_Stats[client][Stat_Healing] - g_LiveBaseStats[client][LiveBase_Healing]) : 0;
    if (credits < 0) credits = loaded ? NonNegativeRenownLive(g_Stats[client][Stat_CreditsCollected] - g_LiveBaseStats[client][LiveBase_Credits]) : 0;
    player.SetInt("damage", damage);
    player.SetInt("tankDamage", tankDamage);
    player.SetInt("healing", healing);
    player.SetInt("support", support);
    player.SetInt("credits", credits);

    // The rest of the full scoreboard on the website: the Score column and
    // the ping as the in-game scoreboard has them, kills and deaths as the
    // game counts them, and assists as this plugin counted them in the run.
    // A value this build of TF2 does not publish is left out.
    int score = ReadRenownLiveScore(resource, "m_iTotalScore", client);
    if (score >= 0) player.SetInt("score", score);
    player.SetInt("kills", NonNegativeRenownLive(GetClientFrags(client)));
    player.SetInt("deaths", NonNegativeRenownLive(GetClientDeaths(client)));
    if (!bot)
    {
        int ping = ReadRenownLiveScore(resource, "m_iPing", client);
        if (ping >= 0) player.SetInt("ping", ping > 9999 ? 9999 : ping);
    }
    if (loaded)
    {
        player.SetInt("assists", NonNegativeRenownLive(g_Stats[client][Stat_Assists] - g_LiveBaseStats[client][LiveBase_Assists]));
    }

    if (loaded)
    {
        player.SetInt("seasonLevel", GetSeasonLevel(client));
        player.SetInt("xpEarned", NonNegativeRenownLive(GetCookieInt(client, g_CookieCareerXp) - g_LiveBaseXp[client]));
        if (IsRenownExtractionActive())
        {
            // What the merc carries and has not taken out yet.
            player.SetInt("haul", GetRenownHaul(client));
        }
        JSONArray contracts = BuildRenownLiveContracts(client);
        player.Set("contracts", contracts);
        delete contracts;
    }
    return player;
}
#endif

#if defined _ripext_included_
public void OnRenownLiveResponse(HTTPResponse response, any value)
{
    g_LiveSentAt = 0;
    bool latest = value == g_LiveUnsentSerial;
    if (IsRenownHttpSuccess(response))
    {
        NoteRenownApiBack(g_LiveOutage, "live match report");
        if (latest)
        {
            delete g_LiveUnsent;
        }
        // Somebody follows this match on the website: the radar sends.
        SetRenownRadarWatched(ReadRenownRadarFlag(response, "radar"));
        return;
    }
    if (NoteRenownApiRestart(g_LiveOutage, response, "live match report"))
    {
        // Sent again soon, unless a newer report goes first.
        if (latest)
        {
            ResendRenownLiveReportSoon();
        }
        return;
    }
    if (latest)
    {
        // Refused: the next report takes its place.
        delete g_LiveUnsent;
    }
    int now = GetTime();
    // An API from before the live board has no such endpoint. Ask again
    // later, without a log line every few seconds.
    if (response.Status == HTTPStatus_NotFound || response.Status == HTTPStatus_MethodNotAllowed)
    {
        g_LiveMutedUntil = now + RENOWN_LIVE_RETRY_SECONDS;
        LogMessage("Renown API has no live match endpoint (HTTP %d). Asking again in %d seconds.", response.Status, RENOWN_LIVE_RETRY_SECONDS);
        return;
    }
    if (now - g_LiveLoggedAt >= RENOWN_LIVE_LOG_SECONDS)
    {
        g_LiveLoggedAt = now;
        LogError("Renown live match report failed with HTTP status %d", response.Status);
    }
}
#endif
