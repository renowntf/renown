#if defined _RENOWN_SYNC_AGAIN_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_AGAIN_INCLUDED

// A merc's last report, sent again through an API restart. The syncs during
// play need no such help: the next one brings the same totals. No other sync
// comes after a run has ended or a merc has left, so losing that one loses
// the run (#265 did the same for the live report).
//
// It goes again as it was, with its own sequence. When a newer sync was
// counted first, the API answers 409: it keeps the run and nothing else.

#if defined _ripext_included_
// Two last reports for each merc of a full Expedition (32), and some who left
// before (#1216).
#define RENOWN_SYNC_AGAIN_MAX 80
// The API takes a sync for 5 minutes after its "syncedAt".
#define RENOWN_SYNC_AGAIN_SECONDS 240
#define RENOWN_SYNC_AGAIN_RUN 64

enum struct RenownSyncAgain
{
    JSONObject payload; // null: free
    int caller;         // GetRenownSyncCaller, which names the report
    int since;          // Unix time it was made
    int tries;          // failed so far
    char run[RENOWN_SYNC_AGAIN_RUN];
    char steamId[32];
    char payouts[RENOWN_PAID_PAYOUTS_LENGTH];
    char grants[RENOWN_PAID_PAYOUTS_LENGTH];
    bool held;
}

RenownSyncAgain g_RenownSyncAgain[RENOWN_SYNC_AGAIN_MAX];

int FindRenownSyncAgain(int caller)
{
    for (int slot = 0; slot < RENOWN_SYNC_AGAIN_MAX; slot++)
    {
        if (g_RenownSyncAgain[slot].payload != null && g_RenownSyncAgain[slot].caller == caller)
        {
            return slot;
        }
    }
    return -1;
}

void DropRenownSyncAgain(int slot)
{
    delete g_RenownSyncAgain[slot].payload;
    g_RenownSyncAgain[slot].caller = 0;
}

// A free place, or the one of an older report of this merc's same run.
static int TakeRenownSyncAgainSlot(const char[] steamId, const char[] run)
{
    int free = -1;
    for (int slot = 0; slot < RENOWN_SYNC_AGAIN_MAX; slot++)
    {
        if (g_RenownSyncAgain[slot].payload == null)
        {
            if (free == -1)
            {
                free = slot;
            }
        }
        else if (StrEqual(g_RenownSyncAgain[slot].steamId, steamId) && StrEqual(g_RenownSyncAgain[slot].run, run))
        {
            DropRenownSyncAgain(slot);
            return slot;
        }
    }
    return free;
}

// Keeps a report until it is answered, and closes the payload then. False
// when there is no room: the payload is still the caller's.
bool KeepRenownSync(JSONObject payload, int caller, const char[] payouts, const char[] grants, bool held, int now)
{
    char steamId[32], run[RENOWN_SYNC_AGAIN_RUN];
    GetRenownJsonString(payload, "steamId", steamId, sizeof(steamId));
    if (payload.HasKey("run"))
    {
        JSONObject report = view_as<JSONObject>(payload.Get("run"));
        GetRenownJsonString(report, "runId", run, sizeof(run));
        delete report;
    }
    int slot = TakeRenownSyncAgainSlot(steamId, run);
    if (slot == -1)
    {
        return false;
    }
    g_RenownSyncAgain[slot].payload = payload;
    g_RenownSyncAgain[slot].caller = caller;
    g_RenownSyncAgain[slot].since = now;
    g_RenownSyncAgain[slot].tries = 0;
    g_RenownSyncAgain[slot].held = held;
    strcopy(g_RenownSyncAgain[slot].run, sizeof(RenownSyncAgain::run), run);
    strcopy(g_RenownSyncAgain[slot].steamId, sizeof(RenownSyncAgain::steamId), steamId);
    strcopy(g_RenownSyncAgain[slot].payouts, sizeof(RenownSyncAgain::payouts), payouts);
    strcopy(g_RenownSyncAgain[slot].grants, sizeof(RenownSyncAgain::grants), grants);
    return true;
}

// Sends a merc's report and takes over the payload.
void PostRenownSync(int client, HTTPRequest request, JSONObject payload)
{
    // The payouts paid so far, for the API to send no more
    // (sync_payout_ids.inc).
    char payouts[RENOWN_PAID_PAYOUTS_LENGTH], grants[RENOWN_PAID_PAYOUTS_LENGTH];
    GetRenownPaidIds(client, g_CookiePaidPayouts, payouts);
    GetRenownPaidIds(client, g_CookiePaidXpGrants, grants);
    bool held = AreRenownPayoutsHeld(client);
    SetRenownPayoutHeaders(request, payouts, grants, held);
    char steamId[32];
    GetRenownJsonString(payload, "steamId", steamId, sizeof(steamId));
    SetRenownBannerHeaders(request, steamId, !held && CanRenownSquadBannerFly());
    // The answer can name achievements this merc just reached. It is matched
    // to the merc by user ID, because the slot can change hands meanwhile.
    int caller = GetRenownSyncCaller(client);
    request.Post(payload, OnRenownSyncResponse, caller);
    // Held: they leave. Otherwise the last report of a run that ended.
    bool last = held || (!g_RunActive && payload.HasKey("run"));
    if (!last || !KeepRenownSync(payload, caller, payouts, grants, held, GetTime()))
    {
        delete payload;
    }
}

// Seconds until a kept report that failed goes again, or 0.0 when it is not
// kept, cannot get better or is too old by then: it is let go.
float FailRenownSyncAgain(int caller, bool restarting, int now)
{
    int slot = FindRenownSyncAgain(caller);
    if (slot == -1)
    {
        return 0.0;
    }
    RenownApiOutage outage;
    outage.tries = ++g_RenownSyncAgain[slot].tries;
    float delay = GetRenownApiRetryDelay(outage);
    if (!restarting || now + RoundToCeil(delay) - g_RenownSyncAgain[slot].since > RENOWN_SYNC_AGAIN_SECONDS)
    {
        DropRenownSyncAgain(slot);
        return 0.0;
    }
    return delay;
}

// Every answer to a sync comes here first. True: it needs no more care.
bool AnswerRenownSyncAgain(HTTPResponse response, int caller)
{
    int slot = FindRenownSyncAgain(caller);
    if (slot == -1)
    {
        return false;
    }
    if (IsRenownHttpSuccess(response))
    {
        DropRenownSyncAgain(slot);
        return false;
    }
    if (response.Status == HTTPStatus_Conflict && g_RenownSyncAgain[slot].tries > 0)
    {
        DropRenownSyncAgain(slot);
        return true;
    }
    float delay = FailRenownSyncAgain(caller, IsRenownApiRestarting(response), GetTime());
    if (delay <= 0.0)
    {
        return false;
    }
    // Not on the map: a merc's last report is often made as the map ends.
    CreateTimer(delay, Timer_RenownSyncAgain, caller);
    return true;
}

public Action Timer_RenownSyncAgain(Handle timer, any caller)
{
    int slot = FindRenownSyncAgain(caller);
    if (slot == -1)
    {
        return Plugin_Stop;
    }
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-sync", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        DropRenownSyncAgain(slot);
        return Plugin_Stop;
    }
    HTTPRequest request = NewRenownServerRequest(url, token);
    SetRenownPayoutHeaders(request, g_RenownSyncAgain[slot].payouts, g_RenownSyncAgain[slot].grants, g_RenownSyncAgain[slot].held);
    SetRenownBannerHeaders(request, g_RenownSyncAgain[slot].steamId, false);
    request.Post(g_RenownSyncAgain[slot].payload, OnRenownSyncResponse, caller);
    LogMessage("Renown sends the last report of %s again (try %d)", g_RenownSyncAgain[slot].steamId, g_RenownSyncAgain[slot].tries + 1);
    return Plugin_Stop;
}
#endif

#if defined RENOWN_TESTS
#include <testing>

#if defined _ripext_included_
static JSONObject MakeRenownSyncAgainTest(const char[] steamId, const char[] runId)
{
    JSONObject payload = new JSONObject();
    payload.SetString("steamId", steamId);
    JSONObject run = new JSONObject();
    run.SetString("runId", runId);
    payload.Set("run", run);
    delete run;
    return payload;
}
#endif

public void RenownTest_SyncAgain()
{
#if defined _ripext_included_
    int now = 1800000000;
    AssertTrue("a last report is kept", KeepRenownSync(MakeRenownSyncAgainTest("1", "a"), -101, "none", "none", true, now));
    AssertTrue("it goes again in 2 s", FailRenownSyncAgain(-101, true, now) == 2.0);
    AssertTrue("then in 4 s", FailRenownSyncAgain(-101, true, now + 2) == 4.0);
    AssertTrue("and is still there", FindRenownSyncAgain(-101) != -1);
    AssertTrue("too old for the API, it is let go", FailRenownSyncAgain(-101, true, now + 235) == 0.0);
    AssertEq("and gone", FindRenownSyncAgain(-101), -1);
    AssertTrue("one that is not kept is not sent again", FailRenownSyncAgain(-101, true, now) == 0.0);

    KeepRenownSync(MakeRenownSyncAgainTest("1", "a"), -102, "none", "none", true, now);
    AssertTrue("a refusal is final", FailRenownSyncAgain(-102, false, now) == 0.0);
    AssertEq("and it is let go", FindRenownSyncAgain(-102), -1);

    KeepRenownSync(MakeRenownSyncAgainTest("1", "a"), -103, "none", "none", false, now);
    KeepRenownSync(MakeRenownSyncAgainTest("1", "a"), -104, "none", "none", true, now);
    AssertEq("a newer report of the same run takes its place", FindRenownSyncAgain(-103), -1);
    KeepRenownSync(MakeRenownSyncAgainTest("1", "b"), -105, "none", "none", true, now);
    KeepRenownSync(MakeRenownSyncAgainTest("2", "a"), -106, "none", "none", true, now);
    bool others = FindRenownSyncAgain(-104) != -1 && FindRenownSyncAgain(-105) != -1 && FindRenownSyncAgain(-106) != -1;
    for (int caller = -106; caller <= -104; caller++)
    {
        int slot = FindRenownSyncAgain(caller);
        if (slot != -1)
        {
            DropRenownSyncAgain(slot);
        }
    }
    AssertTrue("another run and another merc have their own", others);

    int kept = 0;
    char steamId[8];
    for (int report = 0; report < 64; report++)
    {
        IntToString(100 + report / 2, steamId, sizeof(steamId));
        JSONObject payload = MakeRenownSyncAgainTest(steamId, report % 2 == 0 ? "a" : "b");
        if (KeepRenownSync(payload, -200 - report, "none", "none", true, now))
        {
            kept++;
        }
        else
        {
            delete payload;
        }
    }
    for (int report = 0; report < 64; report++)
    {
        int slot = FindRenownSyncAgain(-200 - report);
        if (slot != -1)
        {
            DropRenownSyncAgain(slot);
        }
    }
    AssertEq("two reports for each of 32 mercs are kept", kept, 64);
#endif
}
#endif
