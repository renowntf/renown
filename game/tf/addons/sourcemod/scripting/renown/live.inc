#if defined _RENOWN_LIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_INCLUDED

// The live match report. While mercs are on the server it tells the API every
// few seconds what the match looks like: wave, robots left, and for each merc
// the class, the scoreboard numbers and the contracts that can move here. The
// website shows it to the players of this match on their Play page.
//
// The numbers are the ones on the in-game Mann vs. Machine scoreboard, read
// from the player resource. XP and contract gains are counted from the moment
// a merc joined the run.

#define RENOWN_LIVE_INTERVAL 5.0
#define RENOWN_LIVE_MAX_CONTRACTS 24
// How long the website keeps saying "overrun" after a failed wave.
#define RENOWN_LIVE_LOST_SECONDS 20
// An API without the live endpoint is asked again after this long.
#define RENOWN_LIVE_RETRY_SECONDS 600
#define RENOWN_LIVE_LOG_SECONDS 60

#define RENOWN_LIVE_OUTCOME_NONE 0
#define RENOWN_LIVE_OUTCOME_WON 1
#define RENOWN_LIVE_OUTCOME_LOST 2

// MvM wave class flags on the objective resource. Support and mission robots
// (snipers, spies, sentry busters) do not count toward the robots left.
#define RENOWN_LIVE_CLASS_NORMAL 1
#define RENOWN_LIVE_CLASS_SUPPORT 2
#define RENOWN_LIVE_CLASS_MISSION 4
#define RENOWN_LIVE_CLASS_MINIBOSS 8

enum
{
    LiveBase_Damage,
    LiveBase_Healing,
    LiveBase_Credits,
    LiveBase_TankDamage,
    LiveBase_Count,
};

int g_LiveOutcome;
int g_LiveOutcomeAt;
bool g_LiveWaveRunning;
int g_LiveClearedWave;
int g_LiveRunSerial = 1;
int g_LiveStartedUnix;
bool g_LiveOccupied;
int g_LiveMutedUntil;
int g_LiveLoggedAt;

// What a merc had when they joined this run. A slot can change hands, so the
// baseline belongs to one user ID in one run.
int g_LiveBaseUserId[MAXPLAYERS + 1];
int g_LiveBaseSerial[MAXPLAYERS + 1];
int g_LiveBaseXp[MAXPLAYERS + 1];
int g_LiveBaseStats[MAXPLAYERS + 1][LiveBase_Count];
int g_LiveBaseContract[MAXPLAYERS + 1][RENOWN_MAX_CONTRACTS];

public Action Timer_RenownLive(Handle timer)
{
    SyncRenownLiveMatch();
    return Plugin_Continue;
}

// A new run: every merc starts from what they have now.
void OnRenownLiveRunStarted()
{
    g_LiveRunSerial++;
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
    g_LiveWaveRunning = false;
    g_LiveClearedWave = 0;
    g_LiveStartedUnix = GetTime();
}

void OnRenownLiveWaveStarted(int wave)
{
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
    g_LiveWaveRunning = true;
    // A mission that was reset replays waves it had cleared before.
    if (wave >= 1 && g_LiveClearedWave > wave - 1)
    {
        g_LiveClearedWave = wave - 1;
    }
}

void OnRenownLiveWaveCleared(int wave)
{
    g_LiveWaveRunning = false;
    g_LiveClearedWave = wave;
}

void OnRenownLiveRunWon()
{
    g_LiveWaveRunning = false;
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_WON;
    g_LiveOutcomeAt = GetTime();
}

// TF2 also sends mvm_wave_failed when a mission is reset with no wave
// running. Only a wave that was being played can be lost.
void OnRenownLiveWaveFailed()
{
    if (g_LiveWaveRunning)
    {
        g_LiveOutcome = RENOWN_LIVE_OUTCOME_LOST;
        g_LiveOutcomeAt = GetTime();
    }
    g_LiveWaveRunning = false;
}

bool IsRenownLiveMerc(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsClientSourceTV(client) && !IsClientReplay(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red);
}

void FormatRenownLiveTimestamp(int unixTime, char[] buffer, int maxlen)
{
    // FormatTime prints local time. Measure the offset to print UTC.
    char localTimestamp[32];
    int now = GetTime();
    FormatTime(localTimestamp, sizeof(localTimestamp), "%Y-%m-%dT%H:%M:%S", now);
    int localAsUtc = ParseTime(localTimestamp, "%Y-%m-%dT%H:%M:%S");
    int offset = localAsUtc > 0 ? localAsUtc - now : 0;
    FormatTime(buffer, maxlen, "%Y-%m-%dT%H:%M:%SZ", unixTime - offset);
}

// A scoreboard number of one player, or -1 when this build of TF2 does not
// publish it.
int ReadRenownLiveScore(int resource, const char[] prop, int client)
{
    if (resource <= 0 || !IsValidEntity(resource) || !HasEntProp(resource, Prop_Send, prop))
    {
        return -1;
    }
    int value = GetEntProp(resource, Prop_Send, prop, _, client);
    return value < 0 ? 0 : value;
}

int NonNegativeRenownLive(int value)
{
    return value < 0 ? 0 : value;
}

void EnsureRenownLiveBaseline(int client)
{
    int userId = GetClientUserId(client);
    if (g_LiveBaseUserId[client] == userId && g_LiveBaseSerial[client] == g_LiveRunSerial)
    {
        return;
    }
    g_LiveBaseUserId[client] = userId;
    g_LiveBaseSerial[client] = g_LiveRunSerial;
    g_LiveBaseXp[client] = GetCookieInt(client, g_CookieCareerXp);
    g_LiveBaseStats[client][LiveBase_Damage] = g_Stats[client][Stat_Damage];
    g_LiveBaseStats[client][LiveBase_Healing] = g_Stats[client][Stat_Healing];
    g_LiveBaseStats[client][LiveBase_Credits] = g_Stats[client][Stat_CreditsCollected];
    g_LiveBaseStats[client][LiveBase_TankDamage] = g_Stats[client][Stat_BossDamage];
    for (int contract = 0; contract < RENOWN_MAX_CONTRACTS; contract++)
    {
        if (contract < g_ContractCount)
        {
            EnsureContractPeriod(client, contract);
        }
        g_LiveBaseContract[client][contract] = g_ContractProgress[client][contract];
    }
}

// True when a contract can move on this map in this mode. It follows what
// the contract dispatcher really checks.
bool IsRenownLiveContractHere(int contract)
{
    return MatchesText(GetModeName(), g_ContractMode[contract]) && MatchesText(g_CurrentMap, g_ContractMap[contract]);
}

// The contracts one merc sees on the website: first the ones that moved in
// this run, then the open ones for this map and the ones already under way.
#if defined _ripext_included_
JSONArray BuildRenownLiveContracts(int client)
{
    JSONArray contracts = new JSONArray();
    int listed = 0;
    for (int pass = 0; pass < 2 && listed < RENOWN_LIVE_MAX_CONTRACTS; pass++)
    {
        for (int contract = 0; contract < g_ContractCount && listed < RENOWN_LIVE_MAX_CONTRACTS; contract++)
        {
            EnsureContractPeriod(client, contract);
            int progress = g_ContractProgress[client][contract];
            // A daily or weekly contract that rolled over starts again at 0.
            if (progress < g_LiveBaseContract[client][contract])
            {
                g_LiveBaseContract[client][contract] = 0;
            }
            int start = g_LiveBaseContract[client][contract];
            bool moved = progress > start;
            if (pass == 0)
            {
                if (!moved)
                {
                    continue;
                }
            }
            else
            {
                if (moved || g_ContractCompleted[client][contract] || !IsRenownLiveContractHere(contract))
                {
                    continue;
                }
                // "" matches only a contract with no map of its own.
                bool mapContract = !MatchesText("", g_ContractMap[contract]);
                if (progress <= 0 && !mapContract)
                {
                    continue;
                }
            }
            JSONObject item = new JSONObject();
            item.SetString("id", g_ContractIds[contract]);
            item.SetInt("progress", progress);
            item.SetInt("startProgress", start);
            contracts.Push(item);
            delete item;
            listed++;
        }
    }
    return contracts;
}
#endif

// Robots still to destroy in this wave and the wave's total. False when the
// map has no MvM wave to count.
bool ReadRenownLiveRobots(int &left, int &total)
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount") || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveClassCounts") || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveClassFlags"))
    {
        return false;
    }
    total = GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount");
    if (total <= 0)
    {
        return false;
    }
    static const char countProps[2][] = { "m_nMannVsMachineWaveClassCounts", "m_nMannVsMachineWaveClassCounts2" };
    static const char flagProps[2][] = { "m_nMannVsMachineWaveClassFlags", "m_nMannVsMachineWaveClassFlags2" };
    left = 0;
    for (int table = 0; table < 2; table++)
    {
        if (!HasEntProp(objective, Prop_Send, countProps[table]) || !HasEntProp(objective, Prop_Send, flagProps[table]))
        {
            continue;
        }
        int size = GetEntPropArraySize(objective, Prop_Send, countProps[table]);
        int flagSize = GetEntPropArraySize(objective, Prop_Send, flagProps[table]);
        if (flagSize < size)
        {
            size = flagSize;
        }
        for (int index = 0; index < size; index++)
        {
            int flags = GetEntProp(objective, Prop_Send, flagProps[table], _, index);
            if ((flags & (RENOWN_LIVE_CLASS_NORMAL | RENOWN_LIVE_CLASS_MINIBOSS)) == 0 || (flags & (RENOWN_LIVE_CLASS_SUPPORT | RENOWN_LIVE_CLASS_MISSION)) != 0)
            {
                continue;
            }
            int count = GetEntProp(objective, Prop_Send, countProps[table], _, index);
            if (count > 0)
            {
                left += count;
            }
        }
    }
    if (left > total)
    {
        left = total;
    }
    return true;
}

void SyncRenownLiveMatch()
{
#if defined _ripext_included_
    int now = GetTime();
    if (now < g_LiveMutedUntil)
    {
        return;
    }
    char url[256], token[256], serverId[64], publicAddress[128], map[PLATFORM_MAX_PATH];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    GetConVarString(g_CvarPublicAddress, publicAddress, sizeof(publicAddress));
    GetRenownMapName(map, sizeof(map));
    if (url[0] == '\0' || token[0] == '\0' || serverId[0] == '\0')
    {
        return;
    }

    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownLiveMerc(client) && !IsFakeClient(client))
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
    }
    g_LiveOccupied = humans > 0;
    if (g_LiveStartedUnix <= 0 || g_LiveStartedUnix > now)
    {
        g_LiveStartedUnix = now;
    }

    bool mvm = IsRenownMvmRuntime();
    bool running = mvm ? GameRules_GetRoundState() == RoundState_RoundRunning : g_RunActive;
    char phase[8];
    if (g_LiveOutcome == RENOWN_LIVE_OUTCOME_WON)
    {
        strcopy(phase, sizeof(phase), "won");
    }
    else if (g_LiveOutcome == RENOWN_LIVE_OUTCOME_LOST && now - g_LiveOutcomeAt < RENOWN_LIVE_LOST_SECONDS)
    {
        strcopy(phase, sizeof(phase), "lost");
    }
    else
    {
        strcopy(phase, sizeof(phase), running ? "wave" : "setup");
    }

    int wave = mvm ? ReadRenownMvmCurrentWave() : 0;
    if (wave < 1)
    {
        wave = g_Wave;
    }
    bool won = g_LiveOutcome == RENOWN_LIVE_OUTCOME_WON;
    if (won && g_LiveClearedWave > 0)
    {
        wave = g_LiveClearedWave;
    }
    if (wave < 1)
    {
        wave = 1;
    }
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
    FormatRenownLiveTimestamp(now, syncedAt, sizeof(syncedAt));
    FormatRenownLiveTimestamp(g_LiveStartedUnix, startedAt, sizeof(startedAt));

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("label", serverId);
    payload.SetString("connectAddress", publicAddress);
    payload.SetString("map", map);
    payload.SetString("mode", GetModeName());
    payload.SetString("missionId", g_CurrentMission);
    payload.SetString("runId", g_RunId);
    payload.SetString("phase", phase);
    payload.SetString("syncedAt", syncedAt);
    payload.SetString("startedAt", startedAt);
    payload.SetInt("maxPlayers", GetConVarInt(g_CvarMvmMaxConnectedPlayers));
    payload.SetInt("wave", wave);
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
            FormatRenownLiveTimestamp(now + GetRenownExtractionSecondsLeft(), closesAt, sizeof(closesAt));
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

    static const char classIds[10][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer" };
    int resource = GetPlayerResourceEntity();
    JSONArray players = new JSONArray();
    // Mercs first, then the bots that fill the team.
    for (int pass = 0; pass < 2 && humans > 0; pass++)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            if (!IsRenownLiveMerc(client) || IsFakeClient(client) != (pass == 1))
            {
                continue;
            }
            bool bot = pass == 1;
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
            int classIndex = view_as<int>(TF2_GetPlayerClass(client));
            if (classIndex >= 1 && classIndex <= 9)
            {
                player.SetString("classId", classIds[classIndex]);
            }
            player.SetBool("alive", IsPlayerAlive(client));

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
            players.Push(player);
            delete player;
        }
    }
    payload.Set("players", players);
    delete players;

    ReplaceString(url, sizeof(url), "/server-sync", "/server-live", false);
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Content-Type", "application/json");
    request.Post(payload, OnRenownLiveResponse, 0);
    delete payload;
#endif
}

#if defined _ripext_included_
public void OnRenownLiveResponse(HTTPResponse response, any value)
{
    if (response.Status >= HTTPStatus_OK && response.Status < HTTPStatus_MultipleChoices)
    {
        return;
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
