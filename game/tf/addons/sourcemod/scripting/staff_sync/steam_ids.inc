// Steam ID and IP helpers of staff_sync.sp.

// A personal account's SteamID64. The first 2,039,734,271 accounts start with
// 7656119, the ones after them with 7656120.
bool IsSteamId64(const char[] value)
{
    if (strlen(value) != 17 || (strncmp(value, "7656119", 7) != 0 && strncmp(value, "7656120", 7) != 0))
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
// An account number has 32 bits, so a cell may hold it as a negative number.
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
        int half[2];
        bool odd = StrEqual(pieces[1], "1");
        if ((!odd && !StrEqual(pieces[1], "0")) || StringToInt64(pieces[2], half) == 0 || half[1] != 0 || half[0] < 0)
        {
            return false;
        }
        account = half[0] * 2 + (odd ? 1 : 0);
    }
    else if (strncmp(identity, "[U:1:", 5) == 0)
    {
        int whole[2];
        if (StringToInt64(identity[5], whole) == 0 || whole[1] != 0)
        {
            return false;
        }
        account = whole[0];
    }
    else
    {
        return false;
    }
    if (account == 0)
    {
        return false;
    }
    int parts[2];
    parts[0] = account;
    parts[1] = STAFF_STEAM64_HIGH;
    Int64ToString(parts, steamId64, maxlen);
    return IsSteamId64(steamId64);
}

// An IPv4 address one player can have: not this machine (127.*), no address,
// link-local (169.254.*, also every player behind Steam's relay) or multicast.
// The site has the same rule (game-data staffIp).
bool IsPlayerIp(const char[] value)
{
    char pieces[5][8];
    if (ExplodeString(value, ".", pieces, sizeof(pieces), sizeof(pieces[])) != 4)
    {
        return false;
    }
    int parts[4];
    for (int i = 0; i < 4; i++)
    {
        int length = strlen(pieces[i]);
        if (length == 0 || length > 3 || (length > 1 && pieces[i][0] == '0'))
        {
            return false;
        }
        for (int c = 0; c < length; c++)
        {
            if (!IsCharNumeric(pieces[i][c]))
            {
                return false;
            }
        }
        parts[i] = StringToInt(pieces[i]);
        if (parts[i] > 255)
        {
            return false;
        }
    }
    return parts[0] != 0 && parts[0] != 127 && parts[0] < 224 && !(parts[0] == 169 && parts[1] == 254);
}

// The address a client plays from. False for a bot and for this machine.
bool GetPlayerIp(int client, char[] ip, int maxlen)
{
    return !IsFakeClient(client) && GetClientIP(client, ip, maxlen, true) && IsPlayerIp(ip);
}
