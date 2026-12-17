// Bans of staff_sync.sp at the door: a banned IP is refused before it joins,
// a banned account as soon as Steam names it. Bans and unbans made here, typed
// by an admin (sm_ban, sm_addban, sm_banip, sm_unban) or by StAC, go to the
// site (queue.inc) and never to banned_user.cfg or banned_ip.cfg.

public bool OnClientConnect(int client, char[] rejectmsg, int maxlen)
{
    char ip[16];
    StaffIpBan ban;
    if (!GetPlayerIp(client, ip, sizeof(ip)) || FindIpBan(ip, ban) == -1)
    {
        return true;
    }
    FormatRefusal(ban.expiresAt, ban.reason, rejectmsg, maxlen);
    return false;
}

public void OnClientAuthorized(int client, const char[] auth)
{
    if (!IsFakeClient(client))
    {
        RememberIp(client);
        KickIfBanned(client);
    }
}

void KickBannedPlayers()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientConnected(client) && !IsFakeClient(client))
        {
            KickIfBanned(client);
        }
    }
}

public void Frame_KickBannedPlayers(any data)
{
    KickBannedPlayers();
}

void KickIfBanned(int client)
{
    char steamId64[24], ip[16], message[192];
    StaffBan ban;
    StaffIpBan ipBan;
    if (IsClientAuthorized(client)
        && GetClientAuthId(client, AuthId_SteamID64, steamId64, sizeof(steamId64))
        && FindBan(steamId64, ban))
    {
        AnswerWaitingIp(steamId64);
        FormatRefusal(ban.expiresAt, ban.reason, message, sizeof(message));
        KickClient(client, "%s", message);
    }
    else if (GetPlayerIp(client, ip, sizeof(ip)) && FindIpBan(ip, ipBan) != -1)
    {
        FormatRefusal(ipBan.expiresAt, ipBan.reason, message, sizeof(message));
        KickClient(client, "%s", message);
    }
}

void FormatRefusal(int expiresAt, const char[] reason, char[] message, int maxlen)
{
    if (expiresAt == 0)
    {
        Format(message, maxlen, "You are banned from Renown servers: %s. Appeal on renown.tf", reason);
    }
    else
    {
        Format(message, maxlen, "You are banned from Renown servers for %d more min: %s",
            (expiresAt - GetTime() + 59) / 60, reason);
    }
}

// ---------------------------------------------------------------------------
// Bans made here

// StAC bans as the console, with "stac" as its command, or through sm_addban
// and sm_banip when Steam has not named the player.
bool IsStac(const char[] reason, const char[] command, int source)
{
    return StrEqual(command, "stac") || (source == 0 && strncmp(reason, "[StAC]", 6, false) == 0);
}

// sm_ban and StAC. The kick says why in the site's words, not StAC's.
public Action OnBanClient(int client, int time, int flags, const char[] reason, const char[] kick_message, const char[] command, any source)
{
    StaffCall call;
    if (flags & BANFLAG_IP)
    {
        if (!GetPlayerIp(client, call.ip, sizeof(call.ip)))
        {
            return Plugin_Continue;
        }
    }
    else if (!GetClientAuthId(client, AuthId_SteamID64, call.steamId64, sizeof(call.steamId64)) || !IsSteamId64(call.steamId64))
    {
        return Plugin_Continue;
    }
    GetClientName(client, call.name, sizeof(call.name));
    call.minutes = time;
    call.stac = IsStac(reason, command, source);
    strcopy(call.reason, sizeof(call.reason), reason);
    QueueCall(call, source);
    if (!(flags & BANFLAG_NOKICK))
    {
        KickIfBanned(client);
    }
    return Plugin_Handled;
}

// sm_addban and sm_banip
public Action OnBanIdentity(const char[] identity, int time, int flags, const char[] reason, const char[] command, any source)
{
    StaffCall call;
    if (!ReadIdentity(identity, flags, call))
    {
        return Plugin_Continue;
    }
    FindNameOf(call, call.name, sizeof(call.name));
    call.minutes = time;
    call.stac = IsStac(reason, command, source);
    strcopy(call.reason, sizeof(call.reason), reason);
    QueueCall(call, source);
    RequestFrame(Frame_KickBannedPlayers);
    return Plugin_Handled;
}

// sm_unban: also lets the engine lift an old banned_user.cfg or banned_ip.cfg
// entry.
public Action OnRemoveBan(const char[] identity, int flags, const char[] command, any source)
{
    StaffCall call;
    if (ReadIdentity(identity, flags, call))
    {
        call.action = StaffAction_Unban;
        QueueCall(call, source);
    }
    return Plugin_Continue;
}

// The Steam ID or the IP a command names.
bool ReadIdentity(const char[] identity, int flags, StaffCall call)
{
    if (flags & BANFLAG_IP)
    {
        strcopy(call.ip, sizeof(call.ip), identity);
        return strlen(identity) < sizeof(call.ip) && IsPlayerIp(identity);
    }
    return IdentityToSteamId64(identity, call.steamId64, sizeof(call.steamId64));
}

// The name of the player on this server the ban is for, if there is one.
void FindNameOf(StaffCall call, char[] name, int maxlen)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client) || IsFakeClient(client))
        {
            continue;
        }
        char steamId64[24], ip[16];
        bool same = call.ip[0] != '\0'
            ? GetPlayerIp(client, ip, sizeof(ip)) && StrEqual(ip, call.ip)
            : GetClientAuthId(client, AuthId_SteamID64, steamId64, sizeof(steamId64)) && StrEqual(steamId64, call.steamId64);
        if (same)
        {
            GetClientName(client, name, maxlen);
            return;
        }
    }
}

// sm_staff_check <Steam ID or IP>: what happens when they join.
public Action Command_Check(int client, int args)
{
    char identity[64], message[192], steamId64[24];
    GetCmdArgString(identity, sizeof(identity));
    StripQuotes(identity);
    TrimString(identity);
    StaffBan ban;
    StaffIpBan ipBan;
    if (IsPlayerIp(identity))
    {
        if (FindIpBan(identity, ipBan) != -1)
        {
            FormatRefusal(ipBan.expiresAt, ipBan.reason, message, sizeof(message));
        }
    }
    else if (IsSteamId64(identity) || IdentityToSteamId64(identity, steamId64, sizeof(steamId64)))
    {
        if (FindBan(steamId64[0] != '\0' ? steamId64 : identity, ban))
        {
            FormatRefusal(ban.expiresAt, ban.reason, message, sizeof(message));
        }
    }
    else
    {
        ReplyToCommand(client, "[staff] Usage: sm_staff_check <Steam ID or IP>");
        return Plugin_Handled;
    }
    if (message[0] == '\0')
    {
        ReplyToCommand(client, "[staff] Not banned here.");
    }
    else
    {
        ReplyToCommand(client, "[staff] Refused: %s", message);
    }
    return Plugin_Handled;
}
