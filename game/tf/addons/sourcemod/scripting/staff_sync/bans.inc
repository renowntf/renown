// Bans of staff_sync.sp: the check on join, kicks, and bans or unbans typed
// in game, sent to the site. Steam ID helpers at the end.

public void OnClientAuthorized(int client, const char[] auth)
{
    if (!IsFakeClient(client))
    {
        KickIfBanned(client);
    }
}

void KickBannedPlayers()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientConnected(client) && IsClientAuthorized(client) && !IsFakeClient(client))
        {
            KickIfBanned(client);
        }
    }
}

void KickIfBanned(int client)
{
    char steamId64[24];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId64, sizeof(steamId64)))
    {
        return;
    }
    StaffBan ban;
    if (!g_Bans.GetArray(steamId64, ban, sizeof(ban)))
    {
        return;
    }
    int now = GetTime();
    if (ban.expiresAt != 0 && ban.expiresAt <= now)
    {
        g_Bans.Remove(steamId64);
        return;
    }
    if (ban.expiresAt == 0)
    {
        KickClient(client, "You are banned from Renown servers: %s. Appeal on renown.tf", ban.reason);
    }
    else
    {
        int minutes = (ban.expiresAt - now + 59) / 60;
        KickClient(client, "You are banned from Renown servers for %d more min: %s", minutes, ban.reason);
    }
}

void AddLocalBan(const char[] steamId64, int minutes, const char[] reason)
{
    StaffBan ban;
    ban.expiresAt = minutes > 0 ? GetTime() + minutes * 60 : 0;
    strcopy(ban.reason, sizeof(ban.reason), reason);
    g_Bans.SetArray(steamId64, ban, sizeof(ban));
}

// sm_ban: the site keeps it instead of banned_user.cfg. The kick still happens.
public Action OnBanClient(int client, int time, int flags, const char[] reason, const char[] kick_message, const char[] command, any source)
{
    char steamId64[24];
    if ((flags & BANFLAG_IP) || !GetClientAuthId(client, AuthId_SteamID64, steamId64, sizeof(steamId64)) || !IsSteamId64(steamId64))
    {
        return Plugin_Continue;
    }
    QueueCall(false, steamId64, time, reason, source);
    return Plugin_Handled;
}

// sm_addban
public Action OnBanIdentity(const char[] identity, int time, int flags, const char[] reason, const char[] command, any source)
{
    char steamId64[24];
    if ((flags & BANFLAG_IP) || !IdentityToSteamId64(identity, steamId64, sizeof(steamId64)))
    {
        return Plugin_Continue;
    }
    QueueCall(false, steamId64, time, reason, source);
    return Plugin_Handled;
}

// sm_unban: also lets the engine lift an old banned_user.cfg entry.
public Action OnRemoveBan(const char[] identity, int flags, const char[] command, any source)
{
    char steamId64[24];
    if (!(flags & BANFLAG_IP) && IdentityToSteamId64(identity, steamId64, sizeof(steamId64)))
    {
        QueueCall(true, steamId64, 0, "", source);
    }
    return Plugin_Continue;
}

void QueueCall(bool unban, const char[] steamId64, int minutes, const char[] reason, int source)
{
    StaffCall call;
    call.unban = unban;
    strcopy(call.steamId64, sizeof(call.steamId64), steamId64);
    call.minutes = minutes;
    strcopy(call.reason, sizeof(call.reason), reason);
    if (source > 0 && source <= MaxClients && IsClientInGame(source))
    {
        GetClientAuthId(source, AuthId_SteamID64, call.by, sizeof(call.by));
    }
    // In force here at once, whatever the site says.
    if (unban)
    {
        g_Bans.Remove(steamId64);
    }
    else
    {
        AddLocalBan(steamId64, minutes, reason);
    }
    char url[256], token[256], serverId[64];
    if (GetEndpoint(url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        SendCall(call, url, token, serverId);
    }
    else
    {
        g_Pending.PushArray(call);
    }
}

void SendCall(StaffCall call, const char[] listUrl, const char[] token, const char[] serverId)
{
    char url[300];
    Format(url, sizeof(url), "%s/bans", listUrl);
    JSONObject body = new JSONObject();
    body.SetString("action", call.unban ? "unban" : "ban");
    body.SetString("steamId64", call.steamId64);
    body.SetString("server", serverId);
    if (!call.unban)
    {
        body.SetInt("minutes", call.minutes);
        body.SetString("reason", call.reason);
    }
    if (IsSteamId64(call.by))
    {
        body.SetString("bySteamId64", call.by);
    }
    DataPack pack = new DataPack();
    pack.WriteCell(call.unban);
    pack.WriteString(call.steamId64);
    pack.WriteCell(call.minutes);
    pack.WriteString(call.reason);
    pack.WriteString(call.by);
    NewStaffRequest(url, token).Post(body, OnCallSent, pack);
    delete body;
}

public void OnCallSent(HTTPResponse response, DataPack pack, const char[] error)
{
    StaffCall call;
    pack.Reset();
    call.unban = pack.ReadCell();
    pack.ReadString(call.steamId64, sizeof(call.steamId64));
    call.minutes = pack.ReadCell();
    pack.ReadString(call.reason, sizeof(call.reason));
    pack.ReadString(call.by, sizeof(call.by));
    delete pack;

    if (error[0] != '\0' || response.Status != HTTPStatus_OK)
    {
        // Tried again with the next fetch; in force here meanwhile.
        LogError("Could not send a %s of %s to renown.tf (%s); trying again with the next sync.",
            call.unban ? "unban" : "ban", call.steamId64, error[0] != '\0' ? error : "refused");
        g_Pending.PushArray(call);
        return;
    }
    // The site's list now has it; fetch so this server matches.
    g_ETag[0] = '\0';
    Fetch();
}

void SendPending(const char[] url, const char[] token, const char[] serverId)
{
    int count = g_Pending.Length;
    for (int i = 0; i < count; i++)
    {
        StaffCall call;
        g_Pending.GetArray(0, call);
        g_Pending.Erase(0);
        SendCall(call, url, token, serverId);
    }
}

// ---------------------------------------------------------------------------
// Steam IDs

bool IsSteamId64(const char[] value)
{
    if (strlen(value) != 17 || strncmp(value, "7656119", 7) != 0)
    {
        return false;
    }
    for (int i = 0; i < 17; i++)
    {
        if (!IsCharNumeric(value[i]))
        {
            return false;
        }
    }
    return true;
}

// 76561197960265729 -> STEAM_0:1:0
bool SteamId64ToSteam2(const char[] steamId64, char[] auth, int maxlen)
{
    int parts[2];
    if (!IsSteamId64(steamId64) || StringToInt64(steamId64, parts) != 17 || parts[1] != STAFF_STEAM64_HIGH)
    {
        return false;
    }
    int account = parts[0];
    Format(auth, maxlen, "STEAM_0:%d:%d", account & 1, account >>> 1);
    return true;
}

// STEAM_X:Y:Z or [U:1:N] -> SteamID64. False for an IP or anything else.
bool IdentityToSteamId64(const char[] identity, char[] steamId64, int maxlen)
{
    int account;
    if (strncmp(identity, "STEAM_", 6, false) == 0)
    {
        char pieces[3][16];
        if (ExplodeString(identity[6], ":", pieces, sizeof(pieces), sizeof(pieces[])) != 3)
        {
            return false;
        }
        account = StringToInt(pieces[2]) * 2 + StringToInt(pieces[1]);
    }
    else if (strncmp(identity, "[U:1:", 5) == 0)
    {
        account = StringToInt(identity[5]);
    }
    else
    {
        return false;
    }
    if (account <= 0)
    {
        return false;
    }
    int parts[2];
    parts[0] = account;
    parts[1] = STAFF_STEAM64_HIGH;
    Int64ToString(parts, steamId64, maxlen);
    return IsSteamId64(steamId64);
}
