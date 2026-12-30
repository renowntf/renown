#if defined _RENOWN_SYNC_PAYOUT_IDS_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_PAYOUT_IDS_INCLUDED

// The payouts of a sync answer, each paid once. The API gives them an id and
// sends them again until that id comes back, so an answer that is lost costs
// a merc nothing. The ids paid are in a cookie, next to the XP they paid:
// both are saved, or lost, together.
//
// A merc's last syncs here (they leave, the map ends, the plugin unloads)
// hold their payouts: no answer is paid after them, and the API gives what is
// left to the merc's next sync, on any game server.
//
// XP owed from the site ("birthday.grants") has ids of its own, "grantsId",
// in a cookie of its own, and works the same way.
//
// The ids go in headers: an older API refuses a sync with a field it does not
// know. Its answers have no id and are paid as they always were.

// 12 characters, and the end.
#define RENOWN_PAYOUT_ID_LENGTH 13
// Six ids with commas between them, and the end: within a cookie's 100.
#define RENOWN_PAID_PAYOUTS_LENGTH 78
#define RENOWN_SYNC_RETRY_SECONDS 30.0

Cookie g_CookiePaidPayouts;
Cookie g_CookiePaidXpGrants;
bool g_RenownPayoutsHeld;
bool g_RenownPayoutsHeldFor[MAXPLAYERS + 1];
// Goes up with every hold, so an answer from before one is not paid after it.
int g_RenownPayoutsEpoch;
// The merc's last answer asked for an early sync already.
bool g_RenownSyncRetried[MAXPLAYERS + 1];

void CreateRenownPayoutCookie()
{
    g_CookiePaidPayouts = RegClientCookie("renown_paid_payouts", "The last payouts from the API this game server paid", CookieAccess_Protected);
    g_CookiePaidXpGrants = RegClientCookie("renown_paid_xp_grants", "The last XP from the site this game server paid", CookieAccess_Protected);
}

void HoldRenownPayouts()
{
    g_RenownPayoutsHeld = true;
    g_RenownPayoutsEpoch = (g_RenownPayoutsEpoch + 1) & 0x7F;
}

void ReleaseRenownPayouts()
{
    g_RenownPayoutsHeld = false;
}

// Until they are gone: ResetRenownPayoutsClient ends it.
void HoldRenownPayoutsFor(int client)
{
    g_RenownPayoutsHeldFor[client] = true;
}

void ResetRenownPayoutsClient(int client)
{
    g_RenownPayoutsHeldFor[client] = false;
    g_RenownSyncRetried[client] = false;
}

bool IsRenownPayoutId(const char[] id)
{
    for (int index = 0; index < RENOWN_PAYOUT_ID_LENGTH - 1; index++)
    {
        if (!(id[index] >= '0' && id[index] <= '9') && !(id[index] >= 'a' && id[index] <= 'f'))
        {
            return false;
        }
    }
    return id[RENOWN_PAYOUT_ID_LENGTH - 1] == '\0';
}

// Puts the id first in the list of paid ones, and the oldest falls off the
// end. False when it was in the list: that payout is paid already.
bool AddRenownPaidPayout(char paid[RENOWN_PAID_PAYOUTS_LENGTH], const char[] id)
{
    if (StrContains(paid, id) != -1)
    {
        return false;
    }
    char older[RENOWN_PAID_PAYOUTS_LENGTH];
    strcopy(older, sizeof(older), paid);
    strcopy(paid, sizeof(paid), id);
    if (older[0] != '\0')
    {
        Format(paid, sizeof(paid), "%s,%s", id, older);
    }
    return true;
}

#if defined _ripext_included_
// Names the merc, the hold and the sync number (the low 8 bits, see
// GetRenownAnsweredSync) a sync is from, for its answer.
int GetRenownSyncCaller(int client)
{
    return GetClientUserId(client) | (g_RenownPayoutsEpoch << 16) | ((g_RenownSyncNumber[client] & 0xFF) << 23);
}

int GetRenownSyncCallerClient(int caller)
{
    return GetClientOfUserId(caller & 0xFFFF);
}

// The ids in a cookie of paid ones, or "none".
void GetRenownPaidIds(int client, Cookie cookie, char paid[RENOWN_PAID_PAYOUTS_LENGTH])
{
    GetClientCookie(client, cookie, paid, sizeof(paid));
    if (paid[0] == '\0')
    {
        strcopy(paid, sizeof(paid), "none");
    }
}

// The merc's syncs from here on hold their payouts: they are the last ones.
bool AreRenownPayoutsHeld(int client)
{
    return g_RenownPayoutsHeld || g_RenownPayoutsHeldFor[client];
}

void SetRenownPayoutHeaders(HTTPRequest request, const char[] payouts, const char[] grants, bool held)
{
    request.SetHeader("X-Renown-Payouts", "%s", payouts);
    // Only a plugin that sends this gets owed XP sent again.
    request.SetHeader("X-Renown-Xp-Grants", "%s", grants);
    // This plugin can hand out the tokens picked on the site (tokens.inc).
    request.SetHeader("X-Renown-Token-Grants", "1");
    if (held)
    {
        request.SetHeader("X-Renown-Payouts-Hold", "1");
    }
}

// Whether to pay what this answer hands out. An id is noted as paid here, in
// the same frame as its XP. One that is not paid now comes again.
bool TakeRenownPayouts(int client, HTTPResponse response, int caller)
{
    char id[RENOWN_PAYOUT_ID_LENGTH + 1];
    if (response.Data == null || !GetRenownJsonString(view_as<JSONObject>(response.Data), "payoutId", id, sizeof(id)))
    {
        return true;
    }
    return TakeRenownPaidId(client, g_CookiePaidPayouts, id, caller);
}

// The same for the XP owed from the site, in the answer's "birthday".
bool TakeRenownXpGrants(int client, JSONObject birthday, int caller)
{
    char id[RENOWN_PAYOUT_ID_LENGTH + 1];
    if (!GetRenownJsonString(birthday, "grantsId", id, sizeof(id)))
    {
        return true;
    }
    return TakeRenownPaidId(client, g_CookiePaidXpGrants, id, caller);
}

// Notes an id in its cookie. False when it may not be paid now, or is paid.
static bool TakeRenownPaidId(int client, Cookie cookie, const char[] id, int caller)
{
    if (!IsRenownPayoutId(id) || AreRenownPayoutsHeld(client) || ((caller >> 16) & 0x7F) != g_RenownPayoutsEpoch)
    {
        return false;
    }
    if (!IsRenownPlayer(client) || !g_StateLoaded[client] || !AreClientCookiesCached(client) || IsRenownProgressPaused(client))
    {
        return false;
    }
    char paid[RENOWN_PAID_PAYOUTS_LENGTH];
    GetClientCookie(client, cookie, paid, sizeof(paid));
    if (!AddRenownPaidPayout(paid, id))
    {
        return false;
    }
    SetClientCookie(client, cookie, paid);
    RenownTrace("reward", "client=%d payout=%s", client, id);
    return true;
}

// The API could not finish a part of the sync ("retry"): the next one does it
// again, so it goes early. Once: after that the usual syncs do.
void RetryRenownSync(int client, HTTPResponse response)
{
    if (response.Data == null || !GetRenownJsonBool(view_as<JSONObject>(response.Data), "retry"))
    {
        g_RenownSyncRetried[client] = false;
        return;
    }
    if (g_RenownSyncRetried[client] || g_RenownPayoutsHeld)
    {
        return;
    }
    g_RenownSyncRetried[client] = true;
    CreateTimer(RENOWN_SYNC_RETRY_SECONDS, Timer_RenownSyncRetry, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownSyncRetry(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client != 0)
    {
        SyncPlayer(client);
    }
    return Plugin_Stop;
}
#endif

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_PayoutIds()
{
    AssertTrue("an id of the API", IsRenownPayoutId("0123456789ab"));
    AssertFalse("too short", IsRenownPayoutId("0123456789a"));
    AssertFalse("too long", IsRenownPayoutId("0123456789abc"));
    AssertFalse("not one of its characters", IsRenownPayoutId("0123456789,b"));
    char paid[RENOWN_PAID_PAYOUTS_LENGTH], id[RENOWN_PAYOUT_ID_LENGTH];
    AssertTrue("a new payout is paid", AddRenownPaidPayout(paid, "0123456789ab"));
    AssertStrEq("and noted", paid, "0123456789ab");
    AssertFalse("the same answer again is not", AddRenownPaidPayout(paid, "0123456789ab"));
    for (int index = 1; index <= 5; index++)
    {
        FormatEx(id, sizeof(id), "00000000000%d", index);
        AssertTrue("the next ones are paid", AddRenownPaidPayout(paid, id));
    }
    AssertFalse("the first is still known", AddRenownPaidPayout(paid, "0123456789ab"));
    AssertTrue("a seventh is paid", AddRenownPaidPayout(paid, "000000000006"));
    AssertStrEq("six whole ids are kept", paid, "000000000006,000000000005,000000000004,000000000003,000000000002,000000000001");
    CheckRenownFreelanceTokenKeys();
}
#endif
