#if defined _RENOWN_TIMER_BESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_BESTS_INCLUDED

// The bests the run timer's panels show (renowntf/renown#339): each merc's
// best run and best waves on the mission, and the records with their
// holders, from the boards of the web API. Apart from the compare answer of
// a run (timer.inc), which is asked once when the run starts: this store is
// also there in the setup before it, and for a merc who joins later.
//
// It asks again for a merc without an answer and after a run was saved. What
// it has stays until the new answer is here. Times are in milliseconds: 0
// means no time yet, -1 that the records did not say. Included from timer.inc.

#define RENOWN_BESTS_ASK_SECONDS 15.0
#define RENOWN_BESTS_LOST_SECONDS 60.0

// The board the store is for.
char g_BestsMission[RENOWN_MAX_RUN_MISSION];
char g_BestsTrack[16];
int g_BestsRunRecord = -1;
char g_BestsRunHolder[MAX_NAME_LENGTH];
// Waves by their number in the mission, from 0.
int g_BestsWaveRecord[RENOWN_TIMER_MAX_SPLITS];
char g_BestsWaveHolder[RENOWN_TIMER_MAX_SPLITS][MAX_NAME_LENGTH];
int g_BestsRun[MAXPLAYERS + 1] = { -1, ... };
int g_BestsWave[MAXPLAYERS + 1][RENOWN_TIMER_MAX_SPLITS];
// Whether the merc's times are the newest.
bool g_BestsFresh[MAXPLAYERS + 1];
float g_BestsNextAskAt;
#if defined _ripext_included_
int g_BestsSerial;
bool g_BestsWaiting;
#endif

void ForgetRenownTimerBests(int client)
{
    g_BestsFresh[client] = false;
    g_BestsRun[client] = -1;
    for (int index = 0; index < RENOWN_TIMER_MAX_SPLITS; index++)
    {
        g_BestsWave[client][index] = -1;
    }
}

void ResetRenownTimerBests(const char[] mission, const char[] track)
{
    strcopy(g_BestsMission, sizeof(g_BestsMission), mission);
    strcopy(g_BestsTrack, sizeof(g_BestsTrack), track);
    g_BestsRunRecord = -1;
    g_BestsRunHolder[0] = '\0';
    for (int index = 0; index < RENOWN_TIMER_MAX_SPLITS; index++)
    {
        g_BestsWaveRecord[index] = -1;
        g_BestsWaveHolder[index][0] = '\0';
    }
    for (int client = 0; client <= MaxClients; client++)
    {
        ForgetRenownTimerBests(client);
    }
    g_BestsNextAskAt = 0.0;
#if defined _ripext_included_
    g_BestsSerial++;
    g_BestsWaiting = false;
#endif
}

// A run was saved: the boards may have changed.
stock void MarkRenownTimerBestsOld()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_BestsFresh[client] = false;
    }
    g_BestsNextAskAt = 0.0;
}

int GetRenownBestRun(int client)
{
    return g_BestsRun[client];
}

int GetRenownBestWave(int client, int wave)
{
    return wave >= 1 && wave <= RENOWN_TIMER_MAX_SPLITS ? g_BestsWave[client][wave - 1] : -1;
}

// The mission's record and who holds it.
int GetRenownRunRecord(char[] holder, int maxlen)
{
    strcopy(holder, maxlen, g_BestsRunHolder);
    return g_BestsRunRecord;
}

int GetRenownWaveRecord(int wave, char[] holder, int maxlen)
{
    if (wave < 1 || wave > RENOWN_TIMER_MAX_SPLITS)
    {
        holder[0] = '\0';
        return -1;
    }
    strcopy(holder, maxlen, g_BestsWaveHolder[wave - 1]);
    return g_BestsWaveRecord[wave - 1];
}

// Every second (side_panel.inc): keeps the store on this mission's board and
// asks for the mercs it has nothing new of, ten at a time.
void TickRenownTimerBests()
{
    char mission[RENOWN_MAX_RUN_MISSION], track[16];
    if (g_CvarTimer == null || !g_CvarTimer.BoolValue || !ResolveRenownTimerTrack(track, sizeof(track)) || !ResolveRenownTimerMission(mission, sizeof(mission)))
    {
        return;
    }
    if (!StrEqual(mission, g_BestsMission) || !StrEqual(track, g_BestsTrack))
    {
        ResetRenownTimerBests(mission, track);
    }
    float now = GetEngineTime();
    if (now < g_BestsNextAskAt)
    {
        return;
    }
    char steamIds[RENOWN_TIMER_MAX_SQUAD * 24], steamId[32];
    int asked = 0;
    for (int client = 1; client <= MaxClients && asked < RENOWN_TIMER_MAX_SQUAD; client++)
    {
        if (g_BestsFresh[client] || !IsRenownPlayer(client) || IsFakeClient(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            continue;
        }
        Format(steamIds, sizeof(steamIds), "%s%s%s", steamIds, asked > 0 ? "," : "", steamId);
        asked++;
    }
    if (asked == 0)
    {
        return;
    }
    g_BestsNextAskAt = now + RENOWN_BESTS_ASK_SECONDS;
#if defined _ripext_included_
    RequestRenownTimerBests(steamIds, now);
#endif
}

#if defined _ripext_included_
float g_BestsAskedAt;

void RequestRenownTimerBests(const char[] steamIds, float now)
{
    if (g_BestsWaiting && now - g_BestsAskedAt < RENOWN_BESTS_LOST_SECONDS)
    {
        return;
    }
    HTTPRequest request = NewRenownTimerRequest("compare");
    if (request == null)
    {
        return;
    }
    g_BestsWaiting = true;
    g_BestsAskedAt = now;
    request.AppendQueryParam("missionId", "%s", g_BestsMission);
    request.AppendQueryParam("track", "%s", g_BestsTrack);
    request.AppendQueryParam("steamIds", "%s", steamIds);
    request.Get(OnRenownTimerBestsResponse, g_BestsSerial);
}

public void OnRenownTimerBestsResponse(HTTPResponse response, any serial, const char[] error)
{
    if (serial != g_BestsSerial)
    {
        return;
    }
    g_BestsWaiting = false;
    if (response.Status != HTTPStatus_OK)
    {
        char reason[192];
        DescribeRenownTimerFailure(response, error, reason, sizeof(reason));
        LogRenownTimerFailure("bests", reason);
        return;
    }
    JSONObject root = ReadRenownTimerJson(response);
    if (root == null)
    {
        LogRenownTimerFailure("bests", "the answer is not JSON");
        return;
    }
    int splits[RENOWN_TIMER_MAX_SPLITS], count;
    ReadRenownTimerCompareRecord(root, "record", g_BestsRunRecord, g_BestsRunHolder, sizeof(g_BestsRunHolder), splits, count);
    if (g_BestsRunRecord < 0)
    {
        g_BestsRunRecord = 0;
    }
    ReadRenownWaveRecords(root);
    JSONArray mercs = GetRenownJsonList(root, "mercs");
    if (mercs == null)
    {
        return;
    }
    for (int index = 0; index < mercs.Length; index++)
    {
        JSONObject merc = view_as<JSONObject>(mercs.Get(index));
        if (merc != null)
        {
            ReadRenownMercBests(merc);
            delete merc;
        }
    }
    delete mercs;
}

// The records of the waves. An API without them leaves them unknown.
void ReadRenownWaveRecords(JSONObject root)
{
    JSONArray waves = GetRenownJsonList(root, "waveRecords");
    if (waves == null)
    {
        return;
    }
    for (int index = 0; index < RENOWN_TIMER_MAX_SPLITS; index++)
    {
        g_BestsWaveRecord[index] = 0;
        g_BestsWaveHolder[index][0] = '\0';
    }
    for (int index = 0; index < waves.Length; index++)
    {
        JSONObject record = view_as<JSONObject>(waves.Get(index));
        if (record == null)
        {
            continue;
        }
        int wave = ReadRenownJsonInt(record, "wave", 0);
        if (wave >= 1 && wave <= RENOWN_TIMER_MAX_SPLITS)
        {
            g_BestsWaveRecord[wave - 1] = ReadRenownJsonInt(record, "segmentMs", 0);
            ReadRenownJsonString(record, "displayName", g_BestsWaveHolder[wave - 1], sizeof(g_BestsWaveHolder[]));
        }
        delete record;
    }
    delete waves;
}

void ReadRenownMercBests(JSONObject merc)
{
    char steamId[32];
    if (!ReadRenownJsonString(merc, "steamId", steamId, sizeof(steamId)))
    {
        return;
    }
    int client = FindRenownTimerClientBySteamId(steamId);
    if (client < 1)
    {
        return;
    }
    g_BestsFresh[client] = true;
    g_BestsRun[client] = ReadRenownJsonInt(merc, "personalBestMs", 0);
    if (!HasRenownJsonValue(merc, "bestSegmentsMs"))
    {
        return;
    }
    // One per wave of the route, which starts later on Blitz.
    int segments[RENOWN_TIMER_MAX_SPLITS];
    int count = ReadRenownTimerSplits(merc, "bestSegmentsMs", segments, RENOWN_TIMER_MAX_SPLITS);
    int start = GetRenownTimerStartWave() - 1;
    for (int index = 0; index < RENOWN_TIMER_MAX_SPLITS; index++)
    {
        g_BestsWave[client][index] = index >= start && index - start < count ? segments[index - start] : 0;
    }
}
#endif
