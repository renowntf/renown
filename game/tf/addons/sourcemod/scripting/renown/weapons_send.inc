#if defined _RENOWN_WEAPONS_SEND_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_SEND_INCLUDED

// Weapon mastery: sending the report, reading the answer, and strike lines.
// Included from weapons.inc.

// Sends the report that waits for an answer again, or a new one. Called at
// the moments the robot log reports (SendAllRenownRobotReports), and when a
// merc leaves.
void SendRenownWeaponReport()
{
#if defined _ripext_included_
    int now = GetTime();
    if (g_CvarWeaponMastery == null || !GetConVarBool(g_CvarWeaponMastery) || now < g_WeaponMasteryMutedUntil)
    {
        return;
    }
    // One report out at a time; one with no answer for a while goes again.
    if (g_WeaponMasteryReportSentAt != 0 && now - g_WeaponMasteryReportSentAt < RENOWN_WM_ANSWER_SECONDS)
    {
        return;
    }
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-weapons", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0')
    {
        return;
    }
    AskRenownOldWeaponReport(url, token, serverId);
    if (!StageRenownWeaponReport())
    {
        return;
    }
    BuildRenownWeaponReportBody(serverId, g_WeaponMasteryBody, sizeof(g_WeaponMasteryBody));
    JSONObject payload = JSONObject.FromString(g_WeaponMasteryBody);
    if (payload == null)
    {
        LogError("Renown weapon mastery report %s is not valid JSON; it is dropped", g_WeaponMasteryReportId);
        ClearRenownWeaponSent();
        return;
    }
    KeepRenownWeaponReport(g_WeaponMasteryReportId, g_WeaponMasteryBootStamp);
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(payload, OnRenownWeaponReportResponse, g_WeaponMasteryReportSerial);
    delete payload;
    g_WeaponMasteryReportSentAt = now;
#endif
}

void OnRenownWeaponClientDisconnect(int client)
{
    if (client >= 1 && client <= MaxClients && IsClientInGame(client) && !IsFakeClient(client) && g_WeaponMasteryRecordOfClient[client] != -1)
    {
        // The counts stay under the Steam ID until the API has them.
        SendRenownWeaponReport();
    }
}

#if defined _ripext_included_
public void OnRenownWeaponReportResponse(HTTPResponse response, any serial)
{
    int status = view_as<int>(response.Status);
    int result = FinishRenownWeaponReport(serial, status);
    bool accepted = status >= 200 && status < 300;
    // An answer that came late, for a report already answered, can still
    // name ranks; each is paid once.
    if (accepted && response.Data != null)
    {
        ApplyRenownWeaponNews(view_as<JSONObject>(response.Data));
    }
    if (result != RENOWN_WM_ANSWER_KEPT)
    {
        // Its ranks are kept now (weapons_kept.inc), or the API never takes it.
        char reportId[48];
        FormatEx(reportId, sizeof(reportId), "%d-%d", g_WeaponMasteryBootStamp, serial);
        ForgetRenownWeaponReport(reportId);
    }
    if (result == RENOWN_WM_ANSWER_ACCEPTED && HasRenownWeaponCounts())
    {
        // More than one report's worth was waiting.
        SendRenownWeaponReport();
    }
}

// Reads `news: [{ steamId, strikes: [{ key, name, title, xp }] }]`.
void ApplyRenownWeaponNews(JSONObject root)
{
    JSONArray news = GetRenownJsonList(root, "news");
    if (news == null)
    {
        return;
    }
    for (int index = 0; index < news.Length && index < MAXPLAYERS; index++)
    {
        JSONObject entry = view_as<JSONObject>(news.Get(index));
        if (entry == null)
        {
            continue;
        }
        char steamId[RENOWN_WM_STEAMID_LENGTH];
        if (!entry.GetString("steamId", steamId, sizeof(steamId)) || steamId[0] == '\0' || !entry.HasKey("strikes"))
        {
            delete entry;
            continue;
        }
        JSONArray strikes = view_as<JSONArray>(entry.Get("strikes"));
        delete entry;
        if (strikes == null)
        {
            continue;
        }
        int client = FindRenownWeaponClient(steamId);
        int paid = 0;
        for (int item = 0; item < strikes.Length && item < RENOWN_WM_NEWS_MAX; item++)
        {
            JSONObject strike = view_as<JSONObject>(strikes.Get(item));
            if (strike == null)
            {
                continue;
            }
            char key[96], name[96], title[64];
            GetRenownJsonString(strike, "key", key, sizeof(key));
            GetRenownJsonString(strike, "name", name, sizeof(name));
            GetRenownJsonString(strike, "title", title, sizeof(title));
            int xp = GetRenownJsonInt(strike, "xp");
            delete strike;
            // Kept first: a merc who left is paid when they are back.
            if (!KeepRenownWeaponStrike(steamId, key, name, title, xp) && PayRenownWeaponStrike(client, steamId, key, name, title, xp))
            {
                paid++;
            }
        }
        delete strikes;
        paid += PayKeptRenownWeaponStrikes(client, steamId);
        if (paid > 0)
        {
            PlayRenownContractCompleteSound(client);
            SavePlayerState(client);
        }
    }
    delete news;
}
#endif

// The merc with this Steam ID, here and with progress loaded, or -1.
stock int FindRenownWeaponClient(const char[] steamId)
{
    int record = FindRenownWeaponRecord(steamId);
    if (record != -1 && g_WeaponMasteryUserId[record] != 0)
    {
        int client = GetClientOfUserId(g_WeaponMasteryUserId[record]);
        if (client >= 1 && IsRenownPlayer(client) && g_StateLoaded[client])
        {
            return client;
        }
    }
    char other[RENOWN_WM_STEAMID_LENGTH];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client] && GetClientAuthId(client, AuthId_SteamID64, other, sizeof(other), true) && StrEqual(other, steamId))
        {
            return client;
        }
    }
    return -1;
}

// True the first time this rank is paid to this Steam ID since the plugin
// started; false for an answer that names it again.
bool MarkRenownWeaponStrikePaid(const char[] steamId, const char[] key)
{
    if (g_WeaponMasteryPaid == null)
    {
        g_WeaponMasteryPaid = new StringMap();
    }
    char mark[128];
    FormatEx(mark, sizeof(mark), "%s|%s", steamId, key);
    bool seen;
    if (g_WeaponMasteryPaid.GetValue(mark, seen))
    {
        return false;
    }
    if (g_WeaponMasteryPaid.Size >= RENOWN_WM_PAID_MAX)
    {
        g_WeaponMasteryPaid.Clear();
    }
    g_WeaponMasteryPaid.SetValue(mark, true);
    return true;
}

// Whether this merc can be paid a rank now. While progress is paused XP is
// thrown away (cheats_guard.inc), so a rank waits.
bool CanRenownWeaponStrikePay(int client)
{
    return client >= 1 && IsRenownPlayer(client) && g_StateLoaded[client] && !IsRenownProgressPaused(client);
}

// Pays one new rank and tells the server. The API names each rank once; the
// mark above stops an answer that came twice from paying twice.
bool PayRenownWeaponStrike(int client, const char[] steamId, const char[] key, const char[] rawName, const char[] rawTitle, int xp)
{
    if (!CanRenownWeaponStrikePay(client) || key[0] == '\0' || rawName[0] == '\0')
    {
        return false;
    }
    if (!MarkRenownWeaponStrikePaid(steamId, key))
    {
        return false;
    }
    if (xp < 0)
    {
        xp = 0;
    }
    if (xp > RENOWN_WM_XP_CAP)
    {
        xp = RENOWN_WM_XP_CAP;
    }
    if (xp > 0)
    {
        GrantRenownXp(client, xp);
    }
    char who[MAX_NAME_LENGTH], line[RENOWN_CHAT_LENGTH];
    GetClientName(client, who, sizeof(who));
    FormatRenownWeaponStrike(who, rawName, rawTitle, xp, line, sizeof(line), true);
    RenownChatAll("%s", line);
    return true;
}

// 1000 as "1,000".
void FormatRenownWeaponNumber(int value, char[] text, int maxlen)
{
    char digits[16];
    IntToString(value < 0 ? -value : value, digits, sizeof(digits));
    int length = strlen(digits);
    int pos = 0;
    if (value < 0 && pos < maxlen - 1)
    {
        text[pos++] = '-';
    }
    for (int index = 0; index < length && pos < maxlen - 1; index++)
    {
        if (index > 0 && (length - index) % 3 == 0 && pos < maxlen - 1)
        {
            text[pos++] = ',';
        }
        text[pos++] = digits[index];
    }
    text[pos] = '\0';
}

// The chat line of one new rank:
//   "Name's Direct Hit reached III: Trusted (+300 XP)"
//   "Name is now a Direct Hit Master (+1,000 XP)"
// `colored` puts the chat colours in; the names are shown as text.
void FormatRenownWeaponStrike(const char[] who, const char[] rawName, const char[] rawTitle, int xp, char[] line, int maxlen, bool colored)
{
    char name[96], title[64], format[160], prepared[192], reward[48], number[16];
    strcopy(name, sizeof(name), rawName);
    strcopy(title, sizeof(title), rawTitle);
    reward[0] = '\0';
    if (xp > 0)
    {
        FormatRenownWeaponNumber(xp, number, sizeof(number));
        RenownChatPrepareFormat(" ({xp}+%s XP{reset})", prepared, sizeof(prepared), colored);
        FormatEx(reward, sizeof(reward), prepared, number);
    }
    if (title[0] != '\0')
    {
        int first = CharToLower(title[0]);
        bool vowel = first == 'a' || first == 'e' || first == 'i' || first == 'o' || first == 'u';
        FormatEx(format, sizeof(format), "{value}%%s{reset} is now %s {value}%%s{reset}%%s", vowel ? "an" : "a");
        RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
        FormatEx(line, maxlen, prepared, who, title, reward);
        return;
    }
    // "Direct Hit III: Trusted" is the weapon, then its rank.
    int colon = StrContains(name, ": ");
    int split = -1;
    for (int index = colon - 1; index > 0; index--)
    {
        if (name[index] == ' ')
        {
            split = index;
            break;
        }
    }
    if (colon == -1 || split == -1)
    {
        RenownChatPrepareFormat("{value}%s{reset} reached {value}%s{reset}%s", prepared, sizeof(prepared), colored);
        FormatEx(line, maxlen, prepared, who, name, reward);
        return;
    }
    char rank[64];
    strcopy(rank, sizeof(rank), name[split + 1]);
    name[split] = '\0';
    RenownChatPrepareFormat("{value}%s{reset}'s %s reached {value}%s{reset}%s", prepared, sizeof(prepared), colored);
    FormatEx(line, maxlen, prepared, who, name, rank, reward);
}

#include "renown/weapons_kept.inc"
