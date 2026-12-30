#if defined _RENOWN_HONORS_INCLUDED
    #endinput
#endif
#define _RENOWN_HONORS_INCLUDED

// Daily honours: the title a merc holds today and the small XP bonus that
// comes with it (rules in game-data honors.ts, API in honors-store.ts).
//
// - Each sync answer has an "honors" object: "percent", the extra XP of all
//   the merc's honours with the API's cap applied, and "title", the honour
//   they wear. No honour is 0 and "".
// - Both are believed for ten minutes after the answer (five syncs). With the
//   API down the title and the bonus go away by themselves.
// - GetRenownHonorBonus is the only place that turns the percent into XP;
//   AddPlayerXp (progression.inc) is its only caller.
// - GetRenownHonorTitle is the only place that says which title a merc wears.
//   Chat uses it (cosmetics_chat.inc), and so should anything else that shows
//   a title.
//
// Nothing here touches combat. Included from cosmetics.inc.

#define RENOWN_HONOR_TITLE_LENGTH 48
#define RENOWN_HONOR_FRESH_SECONDS 600
// game-data HONOR_COLOR, without the "#".
#define RENOWN_HONOR_COLOR "70B04A"

ConVar g_CvarRenownHonorBoostMax;
int g_RenownHonorPercent[MAXPLAYERS + 1];
char g_RenownHonorTitle[MAXPLAYERS + 1][RENOWN_HONOR_TITLE_LENGTH];
// Until when the two above are believed (Unix time).
int g_RenownHonorUntil[MAXPLAYERS + 1];
// Hundredths of XP owed, so small pickups add up.
int g_RenownHonorRemainder[MAXPLAYERS + 1];
// Bonus XP the credit notice has not shown yet.
int g_RenownHonorNotice[MAXPLAYERS + 1];
// The percent the log and the merc were last told about.
int g_RenownHonorTold[MAXPLAYERS + 1];

void InitRenownHonors()
{
    g_CvarRenownHonorBoostMax = CreateConVar("renown_honor_boost_max", "50", "Most extra XP in percent a merc's honours can give on this server (0 = no bonus)", _, true, 0.0, true, 50.0);
}

void ResetRenownHonorClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownHonorPercent[client] = 0;
    g_RenownHonorTitle[client][0] = '\0';
    g_RenownHonorUntil[client] = 0;
    g_RenownHonorRemainder[client] = 0;
    g_RenownHonorNotice[client] = 0;
    g_RenownHonorTold[client] = 0;
}

bool IsRenownHonorFresh(int client)
{
    return client >= 1 && client <= MaxClients && GetTime() < g_RenownHonorUntil[client];
}

bool HasRenownHonorTitle(int client)
{
    return IsRenownHonorFresh(client) && g_RenownHonorTitle[client][0] != '\0';
}

// The honour title a merc wears now, colour RENOWN_HONOR_COLOR. False, and
// an empty title, when they hold none or the API has been silent too long.
bool GetRenownHonorTitle(int client, char[] title, int maxlen)
{
    title[0] = '\0';
    if (!HasRenownHonorTitle(client))
    {
        return false;
    }
    strcopy(title, maxlen, g_RenownHonorTitle[client]);
    return true;
}

// The bonus in percent a merc has now, never over the server's own limit.
int GetRenownHonorPercent(int client)
{
    if (!IsRenownHonorFresh(client) || g_CvarRenownHonorBoostMax == null)
    {
        return 0;
    }
    int most = g_CvarRenownHonorBoostMax.IntValue;
    return g_RenownHonorPercent[client] < most ? g_RenownHonorPercent[client] : most;
}

// The extra XP a merc's honours add to `credits`, or 0.
int GetRenownHonorBonus(int client, int credits)
{
    int percent = GetRenownHonorPercent(client);
    if (percent <= 0 || credits <= 0)
    {
        return 0;
    }
    int hundredths = SaturatingAdd(g_RenownHonorRemainder[client], credits * percent);
    g_RenownHonorRemainder[client] = hundredths % 100;
    int bonus = hundredths / 100;
    g_RenownHonorNotice[client] = SaturatingAdd(g_RenownHonorNotice[client], bonus);
    return bonus;
}

// The bonus XP since the last credit notice, once.
int TakeRenownHonorNotice(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return 0;
    }
    int bonus = g_RenownHonorNotice[client];
    g_RenownHonorNotice[client] = 0;
    return bonus;
}

// Keeps what the API said about a merc. A percent below 0 is none.
void SetRenownHonor(int client, int percent, const char[] title)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownHonorPercent[client] = percent > 0 ? percent : 0;
    strcopy(g_RenownHonorTitle[client], sizeof(g_RenownHonorTitle[]), title);
    g_RenownHonorUntil[client] = GetTime() + RENOWN_HONOR_FRESH_SECONDS;
}

#if defined _ripext_included_
// Reads the "honors" object of a sync answer. An answer without one (the API
// could not read the honours) changes nothing: what is known runs out.
void ApplyRenownHonorNews(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONObject honors = GetRenownAnswerObject(response, "honors");
    if (honors == null)
    {
        return;
    }
    char title[RENOWN_HONOR_TITLE_LENGTH];
    GetRenownJsonString(honors, "title", title, sizeof(title));
    int percent = GetRenownJsonInt(honors, "percent");
    delete honors;
    CleanRenownChatText(title, sizeof(title));
    SetRenownHonor(client, percent, title);
    TellRenownHonor(client);
}
#endif

// One log line and one chat line when a holder gets the bonus, and again only
// when it changes.
void TellRenownHonor(int client)
{
    int percent = GetRenownHonorPercent(client);
    if (percent == g_RenownHonorTold[client])
    {
        return;
    }
    g_RenownHonorTold[client] = percent;
    char title[RENOWN_HONOR_TITLE_LENGTH];
    if (percent <= 0 || !GetRenownHonorTitle(client, title, sizeof(title)))
    {
        return;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId)))
    {
        strcopy(steamId, sizeof(steamId), "unknown");
    }
    LogMessage("honors: %s is %s, +%d%% XP", steamId, title, percent);
    RenownChat(client, "Honour today: {item}%s{reset}, {xp}+%d%% XP{reset}", title, percent);
}
