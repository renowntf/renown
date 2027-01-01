#if defined _RENOWN_HEADS_SACK_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_SACK_INCLUDED

// Robot heads: each merc's sack. Included from heads.inc.
//
// The sack counts heads per robot and size, at most 64 kinds (HEAD_LIMITS.sack
// in robot-heads.ts). It belongs to the merc's run: the server's run, or
// their own session in an Expedition. When that run ends with the merc still
// in it (RecordRenownMercRun in leaderboards.inc), the sack is closed: it
// becomes the "heads" part of their sync,
//
//   "heads": { "runId": "mvm_decoy-1764670000",
//              "sack": [{ "robot": "giant-rapid-fire-soldier", "size": "giant", "count": 2 }] }
//
// and goes with every sync until the API answers it with the same runId
// (the API banks a run's sack once, however often it comes). It waits in the
// server's database too (heads_store.inc), so it goes out again when the merc
// is back after a leave or a map change.
//
// A merc who leaves the run early keeps what they picked up: the sack banks
// as they go, under a run id of its own (BankRenownLeavingHeadSack), so a sack
// from the same run after a rejoin banks too. So do heads picked up after the
// run ended, when the merc leaves or the next run starts
// (BankRenownLateHeadSack). A sack from a run that was started over without
// ending is dropped at the next pick-up.

// Keep in step with HEAD_LIMITS.sack in robot-heads.ts.
#define RENOWN_HEAD_SACK_KINDS 64
// More heads of one kind than any run drops.
#define RENOWN_HEAD_COUNT_CAP 999
#define RENOWN_HEAD_RUN_LENGTH 64
// 64 kinds of {"robot":"<47>","size":"buster","count":999} and the run id.
#define RENOWN_HEAD_JSON_LENGTH 6144

char g_HeadSackRobot[MAXPLAYERS + 1][RENOWN_HEAD_SACK_KINDS][RENOWN_ROBOT_ID_LENGTH];
int g_HeadSackSize[MAXPLAYERS + 1][RENOWN_HEAD_SACK_KINDS];
int g_HeadSackCount[MAXPLAYERS + 1][RENOWN_HEAD_SACK_KINDS];
int g_HeadSackKinds[MAXPLAYERS + 1];
char g_HeadSackRun[MAXPLAYERS + 1][RENOWN_HEAD_RUN_LENGTH];
// The closed sack of a run that ended, as its sync JSON, until the API
// answers for it.
char g_HeadPending[MAXPLAYERS + 1][RENOWN_HEAD_JSON_LENGTH];
char g_HeadPendingRun[MAXPLAYERS + 1][RENOWN_HEAD_RUN_LENGTH];

#include "renown/heads_store.inc"

void ResetRenownHeadSack(int client)
{
    g_HeadSackKinds[client] = 0;
    g_HeadSackRun[client][0] = '\0';
}

// A merc who joins or leaves has no sack, open or closed.
void ResetRenownHeadClient(int client)
{
    if (client < 1 || client > MAXPLAYERS)
    {
        return;
    }
    ResetRenownHeadSack(client);
    g_HeadPending[client][0] = '\0';
    g_HeadPendingRun[client][0] = '\0';
    ResetRenownHeadStoreClient(client);
    // Heads they took on the ground show again to whoever gets this slot.
    ForgetRenownHeadsTakenBy(client);
}

// The run a merc's heads count for: their session's in an Expedition, the
// server's otherwise.
void GetRenownHeadRunId(int client, char[] runId, int maxlen)
{
    strcopy(runId, maxlen, HasRenownSession(client) ? g_ExpSessionRunId[client] : g_RunId);
}

int GetRenownHeadSackTotal(int client)
{
    int total = 0;
    for (int kind = 0; kind < g_HeadSackKinds[client]; kind++)
    {
        total += g_HeadSackCount[client][kind];
    }
    return total;
}

// Whether the sack has room for this head: a kind it holds, or room for
// one more kind. A sack from another run is dropped at the pick-up.
bool CanRenownSackTake(int client, const char[] robotId, int size)
{
    char runId[RENOWN_HEAD_RUN_LENGTH];
    GetRenownHeadRunId(client, runId, sizeof(runId));
    return g_HeadSackKinds[client] < RENOWN_HEAD_SACK_KINDS || !StrEqual(g_HeadSackRun[client], runId) || FindRenownHeadKind(client, robotId, size) != -1;
}

// One more head in the merc's sack. Returns the heads in the sack after, or
// 0 when it is full (64 kinds) and this is a new kind.
int AddRenownHeadToSack(int client, const char[] robotId, int size)
{
    char runId[RENOWN_HEAD_RUN_LENGTH];
    GetRenownHeadRunId(client, runId, sizeof(runId));
    if (g_HeadSackKinds[client] > 0 && !StrEqual(g_HeadSackRun[client], runId))
    {
        RenownTrace("head_sack_dropped", "client=%d run=%s kinds=%d", client, g_HeadSackRun[client], g_HeadSackKinds[client]);
        ResetRenownHeadSack(client);
    }
    strcopy(g_HeadSackRun[client], sizeof(g_HeadSackRun[]), runId);
    int kind = FindRenownHeadKind(client, robotId, size);
    if (kind == -1)
    {
        if (g_HeadSackKinds[client] >= RENOWN_HEAD_SACK_KINDS)
        {
            return 0;
        }
        kind = g_HeadSackKinds[client]++;
        strcopy(g_HeadSackRobot[client][kind], sizeof(g_HeadSackRobot[][]), robotId);
        g_HeadSackSize[client][kind] = size;
        g_HeadSackCount[client][kind] = 0;
    }
    if (g_HeadSackCount[client][kind] < RENOWN_HEAD_COUNT_CAP)
    {
        g_HeadSackCount[client][kind]++;
    }
    return GetRenownHeadSackTotal(client);
}

// The mission started over under a new run id (RestartRenownRun): the match
// goes on, so the heads picked up so far stay in their sacks.
void MoveRenownHeadSacks(const char[] fromRun, const char[] toRun)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (StrEqual(g_HeadSackRun[client], fromRun))
        {
            strcopy(g_HeadSackRun[client], sizeof(g_HeadSackRun[]), toRun);
        }
    }
}

int FindRenownHeadKind(int client, const char[] robotId, int size)
{
    for (int kind = 0; kind < g_HeadSackKinds[client]; kind++)
    {
        if (g_HeadSackSize[client][kind] == size && StrEqual(g_HeadSackRobot[client][kind], robotId))
        {
            return kind;
        }
    }
    return -1;
}

// The sack as the "heads" JSON of the sync. Robot ids and run ids are
// letters, digits, dashes and underscores, so nothing needs escaping.
void FormatRenownHeadSackJson(int client, const char[] runId, char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "{\"runId\":\"%s\",\"sack\":[", runId);
    for (int kind = 0; kind < g_HeadSackKinds[client]; kind++)
    {
        char item[128];
        FormatEx(item, sizeof(item), "%s{\"robot\":\"%s\",\"size\":\"%s\",\"count\":%d}", kind > 0 ? "," : "", g_HeadSackRobot[client][kind], g_RenownHeadSizeIds[g_HeadSackSize[client][kind]], g_HeadSackCount[client][kind]);
        StrCat(buffer, maxlen, item);
    }
    StrCat(buffer, maxlen, "]}");
}

// The merc's run ended with them in it: the sack is closed and goes to the
// API with this and every later sync until it is answered. Called before
// the run's last sync.
void BankRenownHeadSack(int client)
{
    char runId[RENOWN_HEAD_RUN_LENGTH];
    GetRenownHeadRunId(client, runId, sizeof(runId));
    if (g_HeadSackKinds[client] == 0 || !StrEqual(g_HeadSackRun[client], runId))
    {
        ResetRenownHeadSack(client);
        return;
    }
    CloseRenownHeadSack(client, runId, true);
}

// The merc leaves before their run ends: the heads so far still go home,
// with the sync they leave with (OnClientDisconnect in renown.sp). Banked as
// "<run>-left-<time>", so the API banks a sack from the same run after a
// rejoin as well.
void BankRenownLeavingHeadSack(int client)
{
    char runId[RENOWN_HEAD_RUN_LENGTH];
    GetRenownHeadRunId(client, runId, sizeof(runId));
    if (g_HeadSackKinds[client] == 0 || !StrEqual(g_HeadSackRun[client], runId))
    {
        ResetRenownHeadSack(client);
        return;
    }
    char bankRunId[RENOWN_HEAD_RUN_LENGTH];
    FormatRenownLeavingHeadRunId(runId, GetTime(), bankRunId, sizeof(bankRunId));
    CloseRenownHeadSack(client, bankRunId, false);
}

// Heads lie around for a while after the last robot, so a merc can pick some
// up when the run is over and its sack is banked. They bank as for a merc who
// leaves, under the run they were picked up in.
void BankRenownLateHeadSack(int client, bool announce)
{
    if (g_HeadSackKinds[client] == 0)
    {
        return;
    }
    char bankRunId[RENOWN_HEAD_RUN_LENGTH];
    FormatRenownLeavingHeadRunId(g_HeadSackRun[client], GetTime(), bankRunId, sizeof(bankRunId));
    CloseRenownHeadSack(client, bankRunId, announce);
}

// The next run starts. A run started over without ending leaves its sacks be.
void BankRenownLateHeadSacks()
{
    if (g_RunActive)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client))
        {
            BankRenownLateHeadSack(client, true);
        }
    }
}

// "<run>-left-<time>", the run cut short to fit (the API takes 64 characters).
void FormatRenownLeavingHeadRunId(const char[] runId, int time, char[] buffer, int maxlen)
{
    char suffix[24];
    FormatEx(suffix, sizeof(suffix), "-left-%d", time);
    int keep = maxlen - strlen(suffix);
    if (keep < 1)
    {
        keep = 1;
    }
    strcopy(buffer, keep, runId);
    StrCat(buffer, maxlen, suffix);
}

// The sack, closed under this bank's run id, waits for the API.
void CloseRenownHeadSack(int client, const char[] runId, bool announce)
{
    // One that is in the database goes out after this one.
    if (g_HeadPending[client][0] != '\0' && !g_HeadPendingStored[client])
    {
        LogMessage("Renown heads: the sack of run %s was never answered by the API and is replaced by run %s", g_HeadPendingRun[client], runId);
    }
    int total = GetRenownHeadSackTotal(client);
    int kinds = g_HeadSackKinds[client];
    FormatRenownHeadSackJson(client, runId, g_HeadPending[client], sizeof(g_HeadPending[]));
    strcopy(g_HeadPendingRun[client], sizeof(g_HeadPendingRun[]), runId);
    ResetRenownHeadSack(client);
    char steamId[32] = "unknown";
    if (client <= MaxClients && IsClientInGame(client))
    {
        GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true);
    }
    // Heads of a match with sv_cheats on are not kept (cheats_guard.inc).
    char storeId[32];
    GetRenownBarGrantSteamId(client, storeId, sizeof(storeId));
    g_HeadPendingStored[client] = !IsRenownProgressPaused(client) && StoreRenownHeadSack(storeId, runId, g_HeadPending[client], GetTime());
    g_HeadPendingRefused[client] = false;
    // Not the sack itself: a full one is longer than a log line can be.
    LogMessage("Renown heads: %s banks %d heads of %d kinds from run %s", steamId, total, kinds, runId);
    if (announce)
    {
        RenownChat(client, "{value}%d{reset} robot %s sent to {cmd}renown.tf{reset}", total, total == 1 ? "head" : "heads");
    }
}

#if defined _ripext_included_
// "heads": the closed sack, while the API has not answered for it. The first
// sync after a join asks the database for one from before.
void AddRenownHeadsSync(int client, JSONObject payload)
{
    char steamId[32];
    GetRenownBarGrantSteamId(client, steamId, sizeof(steamId));
    if (!g_HeadStoreRead[client])
    {
        LoadRenownHeadSack(client, steamId);
    }
    if (g_HeadPending[client][0] == '\0' || g_HeadPendingRefused[client])
    {
        return;
    }
    JSONObject heads = JSONObject.FromString(g_HeadPending[client]);
    if (heads == null)
    {
        LogError("Renown heads: the sack of run %s is not valid JSON and is dropped", g_HeadPendingRun[client]);
        char runId[RENOWN_HEAD_RUN_LENGTH];
        strcopy(runId, sizeof(runId), g_HeadPendingRun[client]);
        SettleRenownHeadSack(client, runId, steamId);
        return;
    }
    payload.Set("heads", heads);
    delete heads;
}

// The API answers "heads" with the run id of the sack it banked.
void AcknowledgeRenownHeadSack(int client, HTTPResponse response)
{
    JSONObject heads = GetRenownAnswerObject(response, "heads");
    if (heads == null)
    {
        return;
    }
    char runId[RENOWN_HEAD_RUN_LENGTH];
    bool named = GetRenownJsonString(heads, "runId", runId, sizeof(runId));
    delete heads;
    if (named)
    {
        char steamId[32];
        GetRenownBarGrantSteamId(client, steamId, sizeof(steamId));
        SettleRenownHeadSack(client, runId, steamId);
    }
}

// A sync the API called wrong (400) may be wrong for its sack. Without it the
// syncs after this one get through; the sack is tried again at the next join.
void HoldRenownRefusedHeadSack(int client, HTTPStatus status)
{
    if (client < 1 || client > MaxClients || status != HTTPStatus_BadRequest || g_HeadPending[client][0] == '\0' || g_HeadPendingRefused[client])
    {
        return;
    }
    g_HeadPendingRefused[client] = true;
    LogMessage("Renown heads: the API refused a sync with the sack of run %s, which waits for the merc's next join", g_HeadPendingRun[client]);
}
#endif

void ReplyRenownHeadSacks(int client)
{
    for (int merc = 1; merc <= MaxClients; merc++)
    {
        if (!IsClientInGame(merc) || (g_HeadSackKinds[merc] == 0 && g_HeadPending[merc][0] == '\0'))
        {
            continue;
        }
        char sack[RENOWN_HEAD_JSON_LENGTH];
        FormatRenownHeadSackJson(merc, g_HeadSackRun[merc], sack, sizeof(sack));
        RenownConsole(client, "%N sack (%d heads): %s", merc, GetRenownHeadSackTotal(merc), sack);
        if (g_HeadPending[merc][0] != '\0')
        {
            RenownConsole(client, "%N waits for the API: %s", merc, g_HeadPending[merc]);
        }
    }
}

// !heads opens Live match, which has the sack's line (menu_more.inc).
int GetRenownHeadSackKinds(int client)
{
    return client >= 1 && client <= MaxClients ? g_HeadSackKinds[client] : 0;
}
