#if defined _RENOWN_GAUNTLET_API_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_API_INCLUDED

// Gauntlet: the MOTD pick page through the Renown API (REST in Pawn). The
// shapes are game-data's (gauntlet-picks.ts):
//
//   POST <api>/server-picks            the round: run, wave, round, seconds
//                                      and each merc's offers and build;
//                                      answers pickRoundId and the picks
//   GET  <api>/server-picks/:id        every 2 s: the perk each merc took
//   POST <api>/server-picks/:id/choices  a pick taken in game (menu,
//                                      !perk, timeout), so the page and
//                                      the squad strip show it
//
// <api> is renown_sync_url with "/server-sync" swapped, with the sync token,
// like every server route. Each merc in the round gets a signed-in MOTD
// ticket with purpose "pick", which lands on the site's /pick page. A merc
// with the HTML MOTD off, without a Steam ID the API takes, or whose ticket
// fails, gets the menu (gauntlet_menu.inc); so does everyone when the round
// cannot be posted, when the API does not answer the post in time, or when the
// plugin has no REST in Pawn.
// Included from gauntlet.inc.

#define RENOWN_GAUNTLET_POLL_SECONDS 2.0
// How much sooner the page closes than the game's own time runs out: one read
// of the picks and the two requests (#950).
#define RENOWN_GAUNTLET_PAGE_LEAD 4
// The API takes no shorter round (pick-schema.ts).
#define RENOWN_GAUNTLET_PAGE_MIN 5
// Seconds the API has to answer the posted round. Nobody sees their offers
// before that, and a request can hang for 30 s of the 40 there are to pick.
#define RENOWN_GAUNTLET_POST_WAIT 6.0

#if defined _ripext_included_
char g_GauntletPickRoundId[40];
// The round the API holds; answers for another round are dropped.
int g_GauntletApiRound;
float g_GauntletNextPollAt;
// Game time the round was posted.
float g_GauntletPostedAt;
// The merc is in the round the API holds, by user ID.
int g_GauntletApiUserId[MAXPLAYERS + 1];
#endif

// The seconds the page stays open with `left` seconds to pick: every pick it
// takes must be read before the first offers are given.
int RenownGauntletPageSeconds(int left)
{
    int seconds = left - RENOWN_GAUNTLET_PAGE_LEAD;
    return seconds < RENOWN_GAUNTLET_PAGE_MIN ? RENOWN_GAUNTLET_PAGE_MIN : seconds;
}

// Whether the mercs have waited long enough for the posted round's page.
bool IsRenownGauntletPostLate(float postedAt, float now)
{
    return now - postedAt >= RENOWN_GAUNTLET_POST_WAIT;
}

// The round's offers go out: the pick page for every merc the API can take,
// the menu for the rest.
void DeliverRenownGauntletPicks()
{
#if defined _ripext_included_
    PostRenownGauntletPickRound();
#endif
    for (int client = 1; client <= MaxClients; client++)
    {
        if (HasRenownGauntletPick(client) && !IsRenownGauntletPickPosted(client))
        {
            ShowRenownGauntletPickFallback(client, "no_api");
        }
    }
}

bool IsRenownGauntletPickPosted(int client)
{
#if defined _ripext_included_
    // A merc can leave before the API answers: their user ID cannot be read.
    return g_GauntletApiUserId[client] != 0 && IsClientInGame(client) && g_GauntletApiUserId[client] == GetClientUserId(client);
#else
    return client < 0;
#endif
}

// Every rules tick while picks are open: read the choices every 2 s. With no
// answer to the posted round the mercs get the menu.
void TickRenownGauntletPickApi()
{
#if defined _ripext_included_
    if (g_GauntletApiRound != 0 && g_GauntletPickRoundId[0] == '\0' && IsRenownGauntletPostLate(g_GauntletPostedAt, GetGameTime()))
    {
        LogError("Renown Gauntlet got no answer about the pick page in %.0f s; the mercs pick in the menu", RENOWN_GAUNTLET_POST_WAIT);
        RenownTrace("gauntlet_api_failed", "round=%d why=slow", g_GauntletApiRound);
        // An answer that still comes is for no round any more.
        ShowRenownGauntletPostedMenus("slow_api");
        return;
    }
    if (g_GauntletPickRoundId[0] == '\0' || GetGameTime() < g_GauntletNextPollAt)
    {
        return;
    }
    g_GauntletNextPollAt = GetGameTime() + RENOWN_GAUNTLET_POLL_SECONDS;
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-picks", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return;
    }
    Format(url, sizeof(url), "%s/%s", url, g_GauntletPickRoundId);
    HTTPRequest request = NewRenownJsonRequest(url, token);
    request.Get(OnRenownGauntletPicksRead, g_GauntletApiRound);
#endif
}

// The round is over: nothing more to read.
void StopRenownGauntletPickApi()
{
#if defined _ripext_included_
    g_GauntletPickRoundId[0] = '\0';
    g_GauntletApiRound = 0;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_GauntletApiUserId[client] = 0;
    }
#endif
}

// A pick taken in game, for the page and the squad strip.
void ReportRenownGauntletChoice(int client, const char[] perkId, const char[] via)
{
#if defined _ripext_included_
    char steamId[32], url[256], token[256], serverId[64];
    if (StrEqual(via, "motd") || g_GauntletPickRoundId[0] == '\0' || !IsRenownGauntletPickPosted(client)
        || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true)
        || !GetRenownServerEndpoint("/server-picks", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return;
    }
    Format(url, sizeof(url), "%s/%s/choices", url, g_GauntletPickRoundId);
    JSONObject choice = new JSONObject();
    choice.SetString("steamId", steamId);
    choice.SetString("offerId", perkId);
    JSONArray choices = new JSONArray();
    choices.Push(choice);
    JSONObject body = new JSONObject();
    body.Set("choices", choices);
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(body, OnRenownGauntletChoiceReported, g_GauntletApiRound);
    delete choice;
    delete choices;
    delete body;
#else
    if (client < 0 && perkId[0] == '\0' && via[0] == '\0')
    {
        return;
    }
#endif
}

#if defined _ripext_included_
// The posted round has no page: the menu for its mercs, and nothing more to
// read.
void ShowRenownGauntletPostedMenus(const char[] why)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownGauntletPickPosted(client))
        {
            ShowRenownGauntletPickFallback(client, why);
        }
    }
    StopRenownGauntletPickApi();
}

// Posts the round with every merc the API can take. False when none could
// be posted.
bool PostRenownGauntletPickRound()
{
    StopRenownGauntletPickApi();
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-picks", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return false;
    }
    JSONArray mercs = new JSONArray();
    for (int client = 1; client <= MaxClients; client++)
    {
        char steamId[32];
        if (!HasRenownGauntletPick(client) || IsFakeClient(client) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) || !IsRenownSteamId64(steamId))
        {
            continue;
        }
        JSONObject merc = BuildRenownGauntletPickMerc(client, steamId);
        mercs.Push(merc);
        delete merc;
        g_GauntletApiUserId[client] = GetClientUserId(client);
    }
    if (mercs.Length == 0)
    {
        delete mercs;
        return false;
    }
    JSONObject body = new JSONObject();
    body.SetString("serverId", serverId);
    body.SetString("runId", g_RunId);
    body.SetString("map", g_CurrentMap);
    body.SetInt("wave", g_GauntletPickWave);
    body.SetInt("round", g_GauntletPickRound);
    body.SetInt("seconds", RenownGauntletPageSeconds(GetRenownGauntletPickSecondsLeft()));
    body.Set("mercs", mercs);
    g_GauntletApiRound = g_GauntletPickRound;
    g_GauntletPostedAt = GetGameTime();
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(body, OnRenownGauntletPickRoundPosted, g_GauntletPickRound);
    RenownTrace("gauntlet_api_post", "round=%d mercs=%d", g_GauntletPickRound, mercs.Length);
    delete mercs;
    delete body;
    return true;
}

JSONObject BuildRenownGauntletPickMerc(int client, const char[] steamId)
{
    JSONObject merc = new JSONObject();
    merc.SetString("steamId", steamId);
    char name[64];
    GetClientName(client, name, sizeof(name));
    CleanRenownRobotName(name);
    merc.SetString("name", name[0] != '\0' ? name : "Merc");
    char classId[16];
    if (!GetRenownClassId(client, classId, sizeof(classId)))
    {
        classId[0] = '\0';
    }
    merc.SetString("classId", classId);
    JSONArray offers = new JSONArray();
    for (int slot = 0; slot < g_GauntletOfferCount[client]; slot++)
    {
        offers.PushString(g_RenownPerkIds[g_GauntletOffers[client][slot]]);
    }
    merc.Set("offers", offers);
    delete offers;
    JSONObject build = new JSONObject();
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        int level = GetRenownPerkLevel(client, view_as<RenownPerk>(perk));
        if (level > 0)
        {
            build.SetInt(g_RenownPerkIds[perk], level);
        }
    }
    merc.Set("build", build);
    delete build;
    return merc;
}

public void OnRenownGauntletPickRoundPosted(HTTPResponse response, any round)
{
    if (round != g_GauntletApiRound || !IsRenownGauntletHolding())
    {
        return;
    }
    JSONObject data = response.Status == HTTPStatus_Created ? view_as<JSONObject>(response.Data) : null;
    if (data == null || !data.GetString("pickRoundId", g_GauntletPickRoundId, sizeof(g_GauntletPickRoundId)))
    {
        LogError("Renown Gauntlet could not open the pick page (HTTP %d); the mercs pick in the menu", response.Status);
        RenownTrace("gauntlet_api_failed", "status=%d", response.Status);
        ShowRenownGauntletPostedMenus("api");
        return;
    }
    g_GauntletNextPollAt = GetGameTime() + RENOWN_GAUNTLET_POLL_SECONDS;
    RenownTrace("gauntlet_api_round", "round=%d id=%s", round, g_GauntletPickRoundId);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownGauntletPickPosted(client) && HasRenownGauntletPick(client))
        {
            // The answer decides between the page and the menu.
            if (QueryClientConVar(client, "cl_disablehtmlmotd", OnRenownGauntletMotdSetting) == QUERYCOOKIE_FAILED)
            {
                OpenRenownGauntletPickPage(client);
            }
        }
    }
}

public void OnRenownGauntletMotdSetting(QueryCookie cookie, int client, ConVarQueryResult result, const char[] name, const char[] value)
{
    if (!HasRenownGauntletPick(client))
    {
        return;
    }
    if (result == ConVarQuery_Okay && StringToInt(value) != 0)
    {
        ShowRenownGauntletPickFallback(client, "motd_off");
        return;
    }
    OpenRenownGauntletPickPage(client);
}

void OpenRenownGauntletPickPage(int client)
{
    g_GauntletPickWindow[client] = true;
    RenownTrace("gauntlet_page", "client=%d", client);
    RequestRenownMotdTicket(client, "/api/renown/motd-ticket", "pick", "");
}

public void OnRenownGauntletPicksRead(HTTPResponse response, any round)
{
    if (round != g_GauntletApiRound || !IsRenownGauntletHolding() || response.Status != HTTPStatus_OK)
    {
        return;
    }
    JSONObject data = view_as<JSONObject>(response.Data);
    JSONArray picks = data != null ? view_as<JSONArray>(data.Get("picks")) : null;
    if (picks == null)
    {
        return;
    }
    for (int index = 0; index < picks.Length; index++)
    {
        JSONObject pick = view_as<JSONObject>(picks.Get(index));
        char steamId[32], chosen[64];
        if (pick.GetString("steamId", steamId, sizeof(steamId)) && !pick.IsNull("chosen") && pick.GetString("chosen", chosen, sizeof(chosen)))
        {
            int client = FindRenownGauntletPickBySteamId(steamId);
            if (client > 0)
            {
                TakeRenownGauntletOffer(client, FindRenownGauntletOfferSlot(client, chosen), "motd");
            }
        }
        delete pick;
    }
    delete picks;
}

// The offer slot holding this perk id, or -1.
int FindRenownGauntletOfferSlot(int client, const char[] perkId)
{
    int perk = FindRenownPerk(perkId);
    for (int slot = 0; slot < g_GauntletOfferCount[client] && perk != -1; slot++)
    {
        if (g_GauntletOffers[client][slot] == perk)
        {
            return slot;
        }
    }
    return -1;
}

int FindRenownGauntletPickBySteamId(const char[] steamId)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        char auth[32];
        if (HasRenownGauntletPick(client) && IsRenownGauntletPickPosted(client) && GetClientAuthId(client, AuthId_SteamID64, auth, sizeof(auth), true) && StrEqual(auth, steamId))
        {
            return client;
        }
    }
    return 0;
}

public void OnRenownGauntletChoiceReported(HTTPResponse response, any round)
{
    if (!IsRenownHttpSuccess(response))
    {
        RenownTrace("gauntlet_api_choice_failed", "round=%d status=%d", round, response.Status);
    }
}
#endif
