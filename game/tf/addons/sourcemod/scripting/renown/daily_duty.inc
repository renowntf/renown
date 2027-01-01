#if defined _RENOWN_DAILY_DUTY_INCLUDED
    #endinput
#endif
#define _RENOWN_DAILY_DUTY_INCLUDED

// Daily duty: the Mann Co. punch card (rules in game-data daily-duty.ts, API
// in daily-duty-store.ts).
//
// - A sync that reports a cleared wave punches the merc's card for the day.
//   The sync answer's "dailyDuty" object says so ("punched": the streak day
//   and its star reward), and the day's XP comes with the birthday grants
//   (birthdays.inc pays every XP grant the API owes).
// - The 7-day and 30-day stars give double XP, started by the next mission;
//   "boostUntil" says until when. It does not stack with the Birthday Boost:
//   both are double XP, so only one counts at a time.
// - The 14-day star gives a Squad Banner. Planted on the site, it reaches the
//   game in the merc's next sync with a mission ("banner": true): everybody
//   in that mission earns +10% XP until it ends. One banner flies per
//   mission. It stays planted until the API hears that it went up, so one
//   that cannot fly, or whose answer is lost, comes again.
//
// Nothing here touches combat.

// A boost longer than this from now is not believed (96 hours).
#define RENOWN_DUTY_BOOST_MAX_SECONDS 345600
#define RENOWN_DUTY_BOOST_MULTIPLIER 2
// game-data DUTY_BANNER_XP_PERCENT.
#define RENOWN_SQUAD_BANNER_PERCENT 10

int g_RenownDutyBoostUntil[MAXPLAYERS + 1];
// The run the Squad Banner flies in, or empty.
char g_RenownBannerRunId[64];
// The last banner raised here: whose it was and the run it went up in. That
// merc's syncs say so until another goes up (SetRenownBannerHeaders).
char g_RenownBannerSteamId[32];
char g_RenownBannerRaisedRun[64];
// Hundredths of XP the banner owes a merc, so small pickups add up.
int g_RenownBannerRemainder[MAXPLAYERS + 1];

void ResetRenownDutyClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownDutyBoostUntil[client] = 0;
    g_RenownBannerRemainder[client] = 0;
    ResetRenownHonorClient(client);
}

bool IsRenownSquadBannerUp()
{
    return g_RunActive && g_RenownBannerRunId[0] != '\0' && StrEqual(g_RenownBannerRunId, g_RunId);
}

// A mission runs and no banner flies over it.
bool CanRenownSquadBannerFly()
{
    return g_RunActive && g_RunId[0] != '\0' && !IsRenownSquadBannerUp();
}

void PutUpRenownSquadBanner(const char[] steamId)
{
    strcopy(g_RenownBannerSteamId, sizeof(g_RenownBannerSteamId), steamId);
    strcopy(g_RenownBannerRaisedRun, sizeof(g_RenownBannerRaisedRun), g_RunId);
    strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), g_RunId);
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RenownBannerRemainder[client] = 0;
    }
}

// The run this merc's banner went up in. False when the last one raised here
// was not theirs.
bool GetRenownRaisedBanner(const char[] steamId, char[] run, int maxlen)
{
    run[0] = '\0';
    if (steamId[0] == '\0' || !StrEqual(g_RenownBannerSteamId, steamId))
    {
        return false;
    }
    strcopy(run, maxlen, g_RenownBannerRaisedRun);
    return run[0] != '\0';
}

// StartRenownRun: the last mission's banner is down.
void OnRenownDutyRunStarted()
{
    g_RenownBannerRunId[0] = '\0';
}

// RestartRenownRun: the match goes on, so a banner that flies stays up.
void OnRenownDutyRunRestarted(bool bannerUp)
{
    if (bannerUp)
    {
        strcopy(g_RenownBannerRunId, sizeof(g_RenownBannerRunId), g_RunId);
        return;
    }
    OnRenownDutyRunStarted();
}

// The Squad Banner's extra XP on `credits`, for any merc in the mission.
int GetRenownSquadBannerBonus(int client, int credits)
{
    if (client < 1 || client > MaxClients || credits <= 0 || !IsRenownSquadBannerUp())
    {
        return 0;
    }
    int hundredths = SaturatingAdd(g_RenownBannerRemainder[client], credits * RENOWN_SQUAD_BANNER_PERCENT);
    g_RenownBannerRemainder[client] = hundredths % 100;
    return hundredths / 100;
}

// The extra XP the daily duty boost adds to `xp`, or 0. While the Birthday
// Boost runs it already doubles the XP, so this adds nothing.
int GetRenownDutyDouble(int client, int xp)
{
    if (client < 1 || client > MaxClients || xp <= 0)
    {
        return 0;
    }
    int now = GetTime();
    if (now >= g_RenownDutyBoostUntil[client] || now < g_RenownBirthdayBoostUntil[client])
    {
        return 0;
    }
    return xp * (RENOWN_DUTY_BOOST_MULTIPLIER - 1);
}

// The daily duty boost and the Squad Banner on `credits`.
int GetRenownDutyBonus(int client, int credits)
{
    return SaturatingAdd(GetRenownSquadBannerBonus(client, credits), GetRenownDutyDouble(client, credits));
}

// The extra XP double XP adds to a paid contract, and its words for the chat
// line (empty without a boost). One boost counts. The Squad Banner, the 2x
// bank and the playlist are for XP from play only.
stock int GetRenownContractBoost(int client, int xp, char[] words, int maxlen)
{
    words[0] = '\0';
    int bonus = GetRenownBirthdayBonus(client, xp);
    if (bonus > 0)
    {
        strcopy(words, maxlen, " (2x XP, Birthday Boost)");
        return bonus;
    }
    bonus = GetRenownDutyDouble(client, xp);
    if (bonus > 0)
    {
        strcopy(words, maxlen, " (2x XP, daily duty)");
    }
    return bonus;
}

#if defined _ripext_included_
// Tells the API whether this merc's planted banner can go up here, and which
// one of theirs did. `ready` is false for a last report: nobody raises a
// banner from its answer. An older API ignores both headers.
void SetRenownBannerHeaders(HTTPRequest request, const char[] steamId, bool ready)
{
    char state[8];
    strcopy(state, sizeof(state), ready ? "ready" : "full");
    request.SetHeader("X-Renown-Squad-Banner", "%s", state);
    char run[sizeof(g_RenownBannerRaisedRun)];
    if (GetRenownRaisedBanner(steamId, run, sizeof(run)))
    {
        request.SetHeader("X-Renown-Squad-Banner-Raised", "%s", run);
    }
}

// Reads the "dailyDuty" object of a sync answer.
void ApplyRenownDutyNews(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    JSONObject duty = GetRenownAnswerObject(response, "dailyDuty");
    if (duty == null)
    {
        return;
    }
    int now = GetTime();
    int boostUntil = GetRenownJsonInt(duty, "boostUntil");
    if (boostUntil > now + RENOWN_DUTY_BOOST_MAX_SECONDS)
    {
        boostUntil = now + RENOWN_DUTY_BOOST_MAX_SECONDS;
    }
    bool boostWasOn = now < g_RenownDutyBoostUntil[client];
    g_RenownDutyBoostUntil[client] = boostUntil > now ? boostUntil : 0;
    if (!boostWasOn && g_RenownDutyBoostUntil[client] > 0)
    {
        int hours = (g_RenownDutyBoostUntil[client] - now + 3599) / 3600;
        RenownChat(client, "Daily duty: {xp}2x XP{reset} for %d hour%s", hours, hours == 1 ? "" : "s");
    }

    // One that cannot go up now stays planted, and comes with a later answer.
    char steamId[32];
    if (GetRenownJsonBool(duty, "banner") && CanRenownSquadBannerFly() && GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        char name[MAX_NAME_LENGTH];
        GetClientName(client, name, sizeof(name));
        CleanRenownChatText(name, sizeof(name));
        PutUpRenownSquadBanner(steamId);
        RenownChatAll("{value}%s{reset}'s Squad Banner: {xp}+%d%% XP{reset} for all", name, RENOWN_SQUAD_BANNER_PERCENT);
    }

    JSONObject punched = GetRenownJsonObject(duty, "punched");
    if (punched != null)
    {
        int day = GetRenownJsonInt(punched, "day");
        char reward[96];
        reward[0] = '\0';
        GetRenownJsonString(punched, "reward", reward, sizeof(reward));
        delete punched;
        CleanRenownChatText(reward, sizeof(reward));
        if (day > 0 && reward[0] != '\0')
        {
            RenownChat(client, "Daily duty day {value}%d{reset} punched: {item}%s{reset}", day, reward);
        }
        else if (day > 0)
        {
            RenownChat(client, "Daily duty day {value}%d{reset} punched", day);
        }
    }
    delete duty;
}
#endif
