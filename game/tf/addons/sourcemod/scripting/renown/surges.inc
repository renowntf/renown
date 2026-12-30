#if defined _RENOWN_SURGES_INCLUDED
    #endinput
#endif
#define _RENOWN_SURGES_INCLUDED

// Surge events: Double XP Rushes and Overcharge Storms, one plan for the
// whole network (game-data surges.ts, API surge-store.ts). Every Renown
// server and the site show the same event at the same moment.
//
// - Each server asks the API (GET /api/renown/surges/server) every minute
//   for what is on and what comes next, and keeps the answer.
// - Double XP Rush: every mode. Each merc earns one more 1x of play XP
//   (credits). The server does not pay it: it reports what each merc earned
//   with the sync (surges_claims.inc) and the API pays it back as XP grants
//   (birthdays.inc), so a server cannot make up an event.
// - Overcharge Storm: Expeditions only. Charged robots come 3x as often
//   (600 in 1000 at most), the classes go 70 / 22 / 8, and a charged robot's
//   bounty pays half again, reported the same way.
//
// Nothing here is sold, and nothing changes combat for mercs.

#define RENOWN_SURGE_POLL_SECONDS 60.0
// A plan this old (no answer since) is not believed any more.
#define RENOWN_SURGE_PLAN_STALE_SECONDS 1800
#define RENOWN_SURGE_PLAN_MAX 8
#define RENOWN_SURGE_ID_LENGTH 32
// The notice before an event, as on the site (SURGE_NOTICE_MINUTES).
#define RENOWN_SURGE_NOTICE_SECONDS 600
// SURGE_EFFECTS in game-data surges.ts.
#define RENOWN_SURGE_RUSH_BONUS_PERCENT 100
#define RENOWN_STORM_CHARGE_TIMES 3
#define RENOWN_STORM_CHARGE_CAP 600
#define RENOWN_STORM_OVER_SHARE 70
#define RENOWN_STORM_MEGA_SHARE 22
#define RENOWN_STORM_KILL_BONUS_PERCENT 50

enum RenownSurgeKind
{
    Surge_None = 0,
    Surge_DoubleXp,
    Surge_Overcharge
}

char g_RenownSurgePlanIds[RENOWN_SURGE_PLAN_MAX][RENOWN_SURGE_ID_LENGTH];
RenownSurgeKind g_RenownSurgePlanKinds[RENOWN_SURGE_PLAN_MAX];
int g_RenownSurgePlanStarts[RENOWN_SURGE_PLAN_MAX];
int g_RenownSurgePlanEnds[RENOWN_SURGE_PLAN_MAX];
int g_RenownSurgePlanCount;
// GetTime() of the last answer, 0 before the first.
int g_RenownSurgePlanAt;
// The API's clock minus this server's, from the last answer.
int g_RenownSurgeClockOffset;
bool g_RenownSurgeAsking;
bool g_RenownSurgeFailing;
float g_RenownSurgeNextAskAt;
// The event whose start was told, and the one whose notice was.
char g_RenownSurgeToldId[RENOWN_SURGE_ID_LENGTH];
RenownSurgeKind g_RenownSurgeToldKind;
char g_RenownSurgeWarnedId[RENOWN_SURGE_ID_LENGTH];
// The connection in each slot that was told of the event on now.
int g_RenownSurgeHeardUserId[MAXPLAYERS + 1];
Handle g_RenownSurgeTimer;

// From the mode timers (modes.inc): every 5 seconds on every map.
void StartRenownSurgeTimer()
{
    if (g_RenownSurgeTimer == null)
    {
        g_RenownSurgeTimer = CreateTimer(5.0, Timer_RenownSurges, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownSurgeTimer()
{
    if (g_RenownSurgeTimer != null)
    {
        KillTimer(g_RenownSurgeTimer);
        g_RenownSurgeTimer = null;
    }
}

// SourceMod closed the handle with the map.
void ForgetRenownSurgeTimer()
{
    g_RenownSurgeTimer = null;
}

public Action Timer_RenownSurges(Handle timer)
{
    if (!g_RenownSurgeAsking && GetEngineTime() >= g_RenownSurgeNextAskAt)
    {
        AskRenownSurges();
    }
    TellRenownSurges();
    return Plugin_Continue;
}

// Now on the API's clock, which the events and the reports use.
int RenownSurgeNow()
{
    return GetTime() + g_RenownSurgeClockOffset;
}

RenownSurgeKind RenownSurgeKindFromName(const char[] name)
{
    if (StrEqual(name, "double_xp"))
    {
        return Surge_DoubleXp;
    }
    if (StrEqual(name, "overcharge"))
    {
        return Surge_Overcharge;
    }
    return Surge_None;
}

void GetRenownSurgeKindName(RenownSurgeKind kind, char[] name, int maxlen)
{
    strcopy(name, maxlen, kind == Surge_Overcharge ? "overcharge" : "double_xp");
}

void GetRenownSurgeLabel(RenownSurgeKind kind, char[] label, int maxlen)
{
    strcopy(label, maxlen, kind == Surge_Overcharge ? "Overcharge Storm" : "Double XP Rush");
}

// The plan's index of the event on at `now`, or -1. A plan with no answer
// for half an hour is not believed: an admin may have cancelled the event.
int FindRenownSurgeAt(int now)
{
    if (g_RenownSurgePlanAt <= 0 || GetTime() - g_RenownSurgePlanAt > RENOWN_SURGE_PLAN_STALE_SECONDS)
    {
        return -1;
    }
    for (int index = 0; index < g_RenownSurgePlanCount; index++)
    {
        if (g_RenownSurgePlanStarts[index] <= now && now < g_RenownSurgePlanEnds[index])
        {
            return index;
        }
    }
    return -1;
}

// The plan's index of the next event to start after `now`, or -1.
int FindRenownNextSurge(int now)
{
    if (g_RenownSurgePlanAt <= 0 || GetTime() - g_RenownSurgePlanAt > RENOWN_SURGE_PLAN_STALE_SECONDS)
    {
        return -1;
    }
    int best = -1;
    for (int index = 0; index < g_RenownSurgePlanCount; index++)
    {
        if (g_RenownSurgePlanStarts[index] > now && (best < 0 || g_RenownSurgePlanStarts[index] < g_RenownSurgePlanStarts[best]))
        {
            best = index;
        }
    }
    return best;
}

// The kind of the event on now, Surge_None when nothing is.
RenownSurgeKind GetRenownActiveSurge()
{
    int index = FindRenownSurgeAt(RenownSurgeNow());
    return index < 0 ? Surge_None : g_RenownSurgePlanKinds[index];
}

// Whether a Storm changes this run's charged robots: Expeditions only.
bool IsRenownStormActive()
{
    return g_Mode == Mode_Expedition && GetRenownActiveSurge() == Surge_Overcharge;
}

// Charged robots per thousand in a Storm.
int GetRenownStormChargePerMille(int perMille)
{
    int stormed = perMille * RENOWN_STORM_CHARGE_TIMES;
    return stormed > RENOWN_STORM_CHARGE_CAP ? RENOWN_STORM_CHARGE_CAP : stormed;
}

// The class of a charged robot in a Storm; roll is 1 to 100.
RenownTier GetRenownStormChargeForRoll(int roll)
{
    if (roll <= RENOWN_STORM_OVER_SHARE)
    {
        return Tier_Overcharged;
    }
    if (roll <= RENOWN_STORM_OVER_SHARE + RENOWN_STORM_MEGA_SHARE)
    {
        return Tier_Megacharged;
    }
    return Tier_Chaos;
}

// One plan entry; false when its fields do not make an event.
bool SetRenownSurgePlanEntry(int index, const char[] id, const char[] kindName, int startsAt, int endsAt)
{
    RenownSurgeKind kind = RenownSurgeKindFromName(kindName);
    if (index < 0 || index >= RENOWN_SURGE_PLAN_MAX || kind == Surge_None || id[0] == '\0' || startsAt <= 0 || endsAt <= startsAt)
    {
        return false;
    }
    strcopy(g_RenownSurgePlanIds[index], RENOWN_SURGE_ID_LENGTH, id);
    g_RenownSurgePlanKinds[index] = kind;
    g_RenownSurgePlanStarts[index] = startsAt;
    g_RenownSurgePlanEnds[index] = endsAt;
    return true;
}

// Chat and the screen: an event starts (or is found on), ends, or is near.
void TellRenownSurges()
{
    int now = RenownSurgeNow();
    int active = FindRenownSurgeAt(now);
    char label[32], text[192];
    if (g_RenownSurgeToldId[0] != '\0' && (active < 0 || !StrEqual(g_RenownSurgePlanIds[active], g_RenownSurgeToldId)))
    {
        GetRenownSurgeLabel(g_RenownSurgeToldKind, label, sizeof(label));
        RenownChatAll("{value}%s{reset} is over on every Renown server", label);
        FormatEx(text, sizeof(text), "SURGE OVER\n%s has ended", label);
        ShowRenownAnnouncement(text);
        g_RenownSurgeToldId[0] = '\0';
        g_RenownSurgeToldKind = Surge_None;
    }
    if (active >= 0 && g_RenownSurgeToldId[0] == '\0')
    {
        strcopy(g_RenownSurgeToldId, sizeof(g_RenownSurgeToldId), g_RenownSurgePlanIds[active]);
        g_RenownSurgeToldKind = g_RenownSurgePlanKinds[active];
        ForgetRenownSurgeHeard();
        int minutes = (g_RenownSurgePlanEnds[active] - now + 59) / 60;
        if (g_RenownSurgeToldKind == Surge_Overcharge)
        {
            FormatEx(text, sizeof(text), "OVERCHARGE STORM\n%d min on every server\nExpeditions: 3x charged robots, 1.5x their XP", minutes);
        }
        else
        {
            FormatEx(text, sizeof(text), "DOUBLE XP RUSH\n%d min on every server\n2x XP from credits, kills and time", minutes);
        }
        ShowRenownAnnouncement(text);
    }
    if (active >= 0)
    {
        TellRenownSurgeToMercs(g_RenownSurgePlanKinds[active], (g_RenownSurgePlanEnds[active] - now + 59) / 60);
    }
    int next = FindRenownNextSurge(now);
    if (next < 0 || g_RenownSurgePlanStarts[next] - now > RENOWN_SURGE_NOTICE_SECONDS || StrEqual(g_RenownSurgePlanIds[next], g_RenownSurgeWarnedId))
    {
        return;
    }
    strcopy(g_RenownSurgeWarnedId, sizeof(g_RenownSurgeWarnedId), g_RenownSurgePlanIds[next]);
    GetRenownSurgeLabel(g_RenownSurgePlanKinds[next], label, sizeof(label));
    int minutes = (g_RenownSurgePlanStarts[next] - now + 59) / 60;
    RenownChatAll("{value}%s{reset} in %d min on every server%s", label, minutes, g_RenownSurgePlanKinds[next] == Surge_Overcharge ? " (Expeditions)" : "");
}

// The chat lines of the event on, once for each merc in play: at the start for
// those on the server, and as they spawn for one who joins later or was still
// loading the map.
void TellRenownSurgeToMercs(RenownSurgeKind kind, int minutes)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || !TakeRenownSurgeHeard(client, GetClientUserId(client)))
        {
            continue;
        }
        if (kind == Surge_Overcharge)
        {
            RenownChat(client, "{value}Overcharge Storm{reset} on every server for %d min", minutes);
            RenownChat(client, "Expeditions: 3x charged robots, {xp}1.5x{reset} their XP");
            continue;
        }
        RenownChat(client, "{value}Double XP Rush{reset} on every server for %d min", minutes);
        RenownChat(client, "{xp}2x XP{reset} from credits, kills and time");
    }
}

// True the first time for this connection in the event on now.
bool TakeRenownSurgeHeard(int client, int userId)
{
    if (g_RenownSurgeHeardUserId[client] == userId)
    {
        return false;
    }
    g_RenownSurgeHeardUserId[client] = userId;
    return true;
}

// A new event: nobody was told of it yet.
void ForgetRenownSurgeHeard()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownSurgeHeardUserId[client] = 0;
    }
}

// The menu's line: the event on and its time left, else the next one.
bool FormatRenownSurgeLine(char[] line, int maxlen)
{
    int now = RenownSurgeNow();
    char label[32];
    int active = FindRenownSurgeAt(now);
    if (active >= 0)
    {
        int left = g_RenownSurgePlanEnds[active] - now;
        GetRenownSurgeLabel(g_RenownSurgePlanKinds[active], label, sizeof(label));
        FormatEx(line, maxlen, "%s: on, %d:%02d left", label, left / 60, left % 60);
        return true;
    }
    int next = FindRenownNextSurge(now);
    if (next < 0)
    {
        return false;
    }
    char wait[16];
    FormatRenownDuration(g_RenownSurgePlanStarts[next] - now, wait, sizeof(wait));
    GetRenownSurgeLabel(g_RenownSurgePlanKinds[next], label, sizeof(label));
    FormatEx(line, maxlen, "Next surge: %s in %s", label, wait);
    return true;
}

void AskRenownSurges()
{
    g_RenownSurgeNextAskAt = GetEngineTime() + RENOWN_SURGE_POLL_SECONDS;
#if defined _ripext_included_
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/surges/server", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    HTTPRequest request = NewRenownServerRequest(url, token, false);
    request.AppendQueryParam("serverId", "%s", serverId);
    request.SetHeader("Accept", "application/json");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    g_RenownSurgeAsking = true;
    request.Get(OnRenownSurgesAnswer, 0);
#endif
}

#if defined _ripext_included_
public void OnRenownSurgesAnswer(HTTPResponse response, any value)
{
    g_RenownSurgeAsking = false;
    char contentType[64];
    if (!IsRenownHttpSuccess(response) || !IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        // Once per outage, not every minute.
        if (!g_RenownSurgeFailing)
        {
            LogMessage("Renown could not read surge events (HTTP %d)", response.Status);
        }
        g_RenownSurgeFailing = true;
        return;
    }
    g_RenownSurgeFailing = false;
    ReadRenownSurgesAnswer(view_as<JSONObject>(response.Data));
}

// Keeps the event on and the ones coming, in the API's Unix times.
void ReadRenownSurgesAnswer(JSONObject answer)
{
    if (answer == null)
    {
        return;
    }
    int apiNow = GetRenownJsonInt(answer, "nowUnix");
    g_RenownSurgeClockOffset = apiNow > 0 ? apiNow - GetTime() : 0;
    int count = 0;
    JSONObject active = GetRenownJsonObject(answer, "active");
    if (active != null)
    {
        count += ReadRenownSurgeEntry(active, count) ? 1 : 0;
        delete active;
    }
    JSONArray upcoming = GetRenownJsonList(answer, "upcoming");
    if (upcoming != null)
    {
        for (int index = 0; index < upcoming.Length && count < RENOWN_SURGE_PLAN_MAX; index++)
        {
            JSONObject surge = view_as<JSONObject>(upcoming.Get(index));
            if (surge == null)
            {
                continue;
            }
            count += ReadRenownSurgeEntry(surge, count) ? 1 : 0;
            delete surge;
        }
        delete upcoming;
    }
    g_RenownSurgePlanCount = count;
    g_RenownSurgePlanAt = GetTime();
}

bool ReadRenownSurgeEntry(JSONObject surge, int index)
{
    char id[RENOWN_SURGE_ID_LENGTH], kind[16];
    GetRenownJsonString(surge, "id", id, sizeof(id));
    GetRenownJsonString(surge, "kind", kind, sizeof(kind));
    return SetRenownSurgePlanEntry(index, id, kind, GetRenownJsonInt(surge, "startsAtUnix"), GetRenownJsonInt(surge, "endsAtUnix"));
}
#endif

#include "renown/surges_claims.inc"
