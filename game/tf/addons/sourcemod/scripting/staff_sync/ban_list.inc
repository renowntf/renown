// The bans in force of staff_sync.sp: accounts by Steam ID, and IPs with the
// account each belongs to (or none). From the site's list, with the bans and
// unbans it has not confirmed yet on top.

#define STAFF_STAC_REASON "Cheating (caught by StAC)" // as game-data STAFF_STAC_REASON
#define STAFF_RECENT_MAX 4096

enum struct StaffBan
{
    int expiresAt; // 0: permanent
    bool withIp;   // the site wants this account's IP
    char reason[128];
}

enum struct StaffIpBan
{
    char ip[16];
    char steamId64[24]; // empty for a ban of the IP alone
    int expiresAt;      // 0: permanent
    char reason[128];
}

StringMap g_Bans;      // SteamID64 -> StaffBan
ArrayList g_IpBans;    // StaffIpBan
StringMap g_RecentIps; // SteamID64 -> the IP they last joined this server from

void ReadBanLists(JSONArray bans, JSONArray ipBans)
{
    g_Bans.Clear();
    for (int i = 0; i < bans.Length; i++)
    {
        JSONObject entry = view_as<JSONObject>(bans.Get(i));
        char steamId64[24];
        StaffBan ban;
        ReadJsonString(entry, "steamId64", steamId64, sizeof(steamId64));
        ReadJsonString(entry, "reason", ban.reason, sizeof(ban.reason));
        ban.expiresAt = ReadExpiry(entry);
        ban.withIp = entry.HasKey("withIp") && entry.GetBool("withIp");
        delete entry;
        if (IsSteamId64(steamId64))
        {
            g_Bans.SetArray(steamId64, ban, sizeof(ban));
        }
    }
    g_IpBans.Clear();
    for (int i = 0; ipBans != null && i < ipBans.Length; i++)
    {
        JSONObject entry = view_as<JSONObject>(ipBans.Get(i));
        StaffIpBan ban;
        ReadJsonString(entry, "ip", ban.ip, sizeof(ban.ip));
        ReadJsonString(entry, "steamId64", ban.steamId64, sizeof(ban.steamId64));
        ReadJsonString(entry, "reason", ban.reason, sizeof(ban.reason));
        ban.expiresAt = ReadExpiry(entry);
        delete entry;
        if (IsPlayerIp(ban.ip))
        {
            g_IpBans.PushArray(ban);
        }
    }
    // What the site has not confirmed yet stays as it is here.
    for (int i = 0; i < g_Pending.Length; i++)
    {
        StaffCall call;
        g_Pending.GetArray(i, call);
        ApplyCall(call);
    }
}

int ReadExpiry(JSONObject entry)
{
    return !entry.HasKey("expiresAt") || entry.IsNull("expiresAt") ? 0 : entry.GetInt("expiresAt");
}

void ApplyCall(StaffCall call)
{
    switch (call.action)
    {
        case StaffAction_Ban:
        {
            StaffBan ban;
            ban.expiresAt = call.minutes > 0 ? call.at + call.minutes * 60 : 0;
            strcopy(ban.reason, sizeof(ban.reason),
                call.stac ? STAFF_STAC_REASON : call.reason[0] != '\0' ? call.reason : "Banned in game");
            if (IsOver(ban.expiresAt))
            {
                return;
            }
            if (call.steamId64[0] != '\0')
            {
                g_Bans.SetArray(call.steamId64, ban, sizeof(ban));
            }
            if (call.ip[0] != '\0')
            {
                AddIpBan(call.ip, call.steamId64, ban);
            }
        }
        case StaffAction_Unban:
        {
            if (call.steamId64[0] != '\0')
            {
                LiftAccount(call.steamId64);
            }
            if (call.ip[0] != '\0')
            {
                LiftIp(call.ip);
            }
        }
        case StaffAction_AddIp:
        {
            StaffBan ban;
            if (g_Bans.GetArray(call.steamId64, ban, sizeof(ban)))
            {
                ban.withIp = false;
                g_Bans.SetArray(call.steamId64, ban, sizeof(ban));
                AddIpBan(call.ip, call.steamId64, ban);
            }
        }
    }
}

void AddIpBan(const char[] ip, const char[] steamId64, StaffBan ban)
{
    StaffIpBan entry;
    strcopy(entry.ip, sizeof(entry.ip), ip);
    strcopy(entry.steamId64, sizeof(entry.steamId64), steamId64);
    strcopy(entry.reason, sizeof(entry.reason), ban.reason);
    entry.expiresAt = ban.expiresAt;
    g_IpBans.PushArray(entry);
}

// An account's ban, with every IP banned with it.
void LiftAccount(const char[] steamId64)
{
    g_Bans.Remove(steamId64);
    for (int i = g_IpBans.Length - 1; i >= 0; i--)
    {
        StaffIpBan ban;
        g_IpBans.GetArray(i, ban);
        if (StrEqual(ban.steamId64, steamId64))
        {
            g_IpBans.Erase(i);
        }
    }
}

// Every ban of an IP, with the accounts they belong to.
void LiftIp(const char[] ip)
{
    StaffIpBan ban;
    int at;
    while ((at = FindIpBan(ip, ban)) != -1)
    {
        g_IpBans.Erase(at);
        if (ban.steamId64[0] != '\0')
        {
            LiftAccount(ban.steamId64);
        }
    }
}

bool IsOver(int expiresAt)
{
    return expiresAt != 0 && expiresAt <= GetTime();
}

bool FindBan(const char[] steamId64, StaffBan ban)
{
    return g_Bans.GetArray(steamId64, ban, sizeof(ban)) && !IsOver(ban.expiresAt);
}

// The index of a ban in force of this IP, or -1.
int FindIpBan(const char[] ip, StaffIpBan ban)
{
    for (int i = 0; i < g_IpBans.Length; i++)
    {
        g_IpBans.GetArray(i, ban);
        if (StrEqual(ban.ip, ip) && !IsOver(ban.expiresAt))
        {
            return i;
        }
    }
    return -1;
}

// ---------------------------------------------------------------------------
// The IP of an account banned with its IP

void RememberIp(int client)
{
    char steamId64[24], ip[16];
    if (!GetPlayerIp(client, ip, sizeof(ip)) || !GetClientAuthId(client, AuthId_SteamID64, steamId64, sizeof(steamId64)))
    {
        return;
    }
    if (g_RecentIps.Size >= STAFF_RECENT_MAX)
    {
        g_RecentIps.Clear();
    }
    g_RecentIps.SetString(steamId64, ip);
}

// Sends the site the IP of one it waits for, when this server has seen them.
void AnswerWaitingIp(const char[] steamId64)
{
    StaffBan ban;
    StaffCall call;
    if (!FindBan(steamId64, ban) || !ban.withIp || !g_RecentIps.GetString(steamId64, call.ip, sizeof(call.ip)))
    {
        return;
    }
    call.action = StaffAction_AddIp;
    strcopy(call.steamId64, sizeof(call.steamId64), steamId64);
    QueueCall(call);
}

void AnswerWaitingIps()
{
    StringMapSnapshot ids = g_Bans.Snapshot();
    for (int i = 0; i < ids.Length; i++)
    {
        char steamId64[24];
        ids.GetKey(i, steamId64, sizeof(steamId64));
        AnswerWaitingIp(steamId64);
    }
    delete ids;
}
