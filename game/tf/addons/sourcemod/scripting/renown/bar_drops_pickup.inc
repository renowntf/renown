#if defined _RENOWN_BAR_DROPS_PICKUP_INCLUDED
    #endinput
#endif
#define _RENOWN_BAR_DROPS_PICKUP_INCLUDED

// Gold bars and bundles picked up in a match: who may, the pickup's own id,
// and the grant the API pays. Included from bar_drops.inc.

// The match's name for the API: the time in g_RenownMatchRunId
// ("<map>-<time>"), which a mission started over keeps, so a vote opens no
// second limit. False before the first run.
bool GetRenownBarDropMatch(const char[] runId, char[] match, int maxlen)
{
    match[0] = '\0';
    int dash = FindCharInString(runId, '-', true);
    int length = dash == -1 ? 0 : strlen(runId) - dash - 1;
    if (length < 1 || length >= maxlen)
    {
        return false;
    }
    for (int index = dash + 1; runId[index] != '\0'; index++)
    {
        if (!IsCharNumeric(runId[index]))
        {
            return false;
        }
    }
    strcopy(match, maxlen, runId[dash + 1]);
    return true;
}

// Who the counts are of: a merc who leaves and comes back keeps theirs.
void GetRenownBarDropFinder(int client, char[] finder, int maxlen)
{
    GetRenownBarGrantSteamId(client, finder, maxlen);
    if (finder[0] == '\0')
    {
        FormatEx(finder, maxlen, "user-%d", GetClientUserId(client));
    }
}

// The counts start again with a new match.
void FollowRenownBarDropMatch(const char[] match)
{
    if (!StrEqual(g_RenownBarDropMatch, match))
    {
        strcopy(g_RenownBarDropMatch, sizeof(g_RenownBarDropMatch), match);
        g_RenownBarDropTaken.Clear();
    }
}

int GetRenownBarsTaken(const char[] finder)
{
    int bars = 0;
    g_RenownBarDropTaken.GetValue(finder, bars);
    return bars;
}

bool IsRenownBarDayFull(const char[] finder, int day)
{
    int full = 0;
    return g_RenownBarDropFullDay.GetValue(finder, full) && full == day;
}

// Whether this merc may pick bars up now. If not they stay for the others.
bool CanRenownTakeFoundBars(int client)
{
    char match[sizeof(g_RenownBarDropMatch)], finder[32];
    if (!g_CvarBarDrops.BoolValue || !IsRenownBarDropMerc(client) || !GetRenownBarDropMatch(g_RenownMatchRunId, match, sizeof(match)))
    {
        return false;
    }
    FollowRenownBarDropMatch(match);
    GetRenownBarDropFinder(client, finder, sizeof(finder));
    bool dayFull = IsRenownBarDayFull(finder, GetTime() / 86400);
    if (!dayFull && GetRenownBarsTaken(finder) < g_CvarBarDropMatchCap.IntValue)
    {
        return true;
    }
    if (GetTime() >= g_RenownBarDropToldAt[client] + RENOWN_BAR_DROP_TELL_EVERY)
    {
        g_RenownBarDropToldAt[client] = GetTime();
        RenownChat(client, "You found all the gold you can %s. This one is for your squad", dayFull ? "today" : "in this match");
    }
    return false;
}

// "<match>-<time>-<user ID>-<serial>": unique on this server, [a-z0-9-] only.
void FormatRenownFoundBarsId(const char[] match, int at, int userId, int serial, char[] id, int maxlen)
{
    FormatEx(id, maxlen, "%s-%d-%d-%d", match, at, userId, serial);
}

// Whether the bars with this id were found in the match of this run id.
bool IsRenownFoundBarsOfMatch(const char[] id, const char[] runId)
{
    char match[sizeof(g_RenownBarDropMatch)], found[sizeof(g_RenownBarDropMatch)];
    return GetRenownBarDropMatch(runId, match, sizeof(match)) && SplitString(id, "-", found, sizeof(found)) != -1 && StrEqual(found, match);
}

// Whether they were found in a match before this one.
bool IsRenownFoundBarsFromBefore(const char[] id)
{
    return !IsRenownFoundBarsOfMatch(id, g_RenownMatchRunId);
}

// From AwardDrop, once CanRenownTakeFoundBars said yes. The API's answer tells
// the merc how much it paid.
void AwardRenownFoundBars(int client, RenownDropKind kind, int bars)
{
    char id[RENOWN_BAR_GRANT_ID_LENGTH], finder[32];
    g_RenownBarDropSerial++;
    FormatRenownFoundBarsId(g_RenownBarDropMatch, GetTime(), GetClientUserId(client), g_RenownBarDropSerial, id, sizeof(id));
    if (!QueueRenownBarGrant(client, kind == Drop_BarBundle ? BarGrant_BarBundle : BarGrant_GoldBar, bars, id))
    {
        return;
    }
    GetRenownBarDropFinder(client, finder, sizeof(finder));
    g_RenownBarDropTaken.SetValue(finder, GetRenownBarsTaken(finder) + bars);
    LogDropPickup(client, kind == Drop_BarBundle ? "bar-bundle" : "gold-bar", bars);
#if defined _ripext_included_
    SendRenownBarGrants(client);
#endif
}

#if defined _ripext_included_
// From the player config: whether this API pays found bars.
void SetRenownBarDropsPaid(bool paid)
{
    g_RenownBarDropsPaid = paid;
}

// The grant as the API takes it (bars.inc). The match is the id's first part:
// it may be sent after the next match began.
void WriteRenownFoundBarsGrant(JSONObject grant, RenownBarGrantKind kind, int bars, const char[] id)
{
    char match[sizeof(g_RenownBarDropMatch)];
    SplitString(id, "-", match, sizeof(match));
    grant.SetString("kind", kind == BarGrant_BarBundle ? "bar-bundle" : "gold-bar");
    grant.SetString("id", id);
    grant.SetString("match", match);
    grant.SetInt("bars", bars);
}

// The API cut a pickup: it counts across servers and restarts, so it knows
// better than the counts here. Bars that waited for the API may be from an
// older match, whose limit says nothing about this one.
void NoteRenownBarDropCap(int client, JSONObject answer, bool olderMatch)
{
    char cap[8], finder[32];
    if (!ReadRenownJsonString(answer, "dropCap", cap, sizeof(cap)))
    {
        return;
    }
    GetRenownBarDropFinder(client, finder, sizeof(finder));
    if (StrEqual(cap, "day"))
    {
        g_RenownBarDropFullDay.SetValue(finder, GetTime() / 86400);
        RenownChat(client, "You found all the gold you can today");
        return;
    }
    if (olderMatch)
    {
        return;
    }
    g_RenownBarDropTaken.SetValue(finder, RENOWN_BAR_DROP_MATCH_CAP);
    RenownChat(client, "You found all the gold you can in this match");
}
#endif
