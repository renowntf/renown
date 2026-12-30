#if defined _RENOWN_PRIVATE_SERVER_INCLUDED
    #endinput
#endif
#define _RENOWN_PRIVATE_SERVER_INCLUDED

// Private servers, off by default. A server is public until the API's
// heartbeat answer says { "private": true, "allow": ["<SteamID64>", ...] }
// (an admin marks the server private on the API). A private server turns
// away anyone not on the list as soon as Steam has said who they are
// (OnClientAuthorized), and stops advertising itself to Steam's master
// server, so it leaves the server browser. When it turns private with nobody
// playing, those already on who are not on the list are turned away too: a
// merc in spectator does not count as on the server, so the API gives it
// away. A public server never turns anyone away. The crew hold (crew.inc) is
// separate and unchanged.
//
// The browser: TF2's engine has sv_allow_server_adverisement_to_master_server
// (the misspelling is the engine's), which stops the master server heartbeat.
// sv_visiblemaxplayers is no help: the engine also turns away players above
// it, and MvM sets it to the defenders' slots on every map. sv_tags only
// labels a server, it does not hide it.

#define RENOWN_PRIVATE_KICK_MESSAGE "This is a private Renown server"
#define RENOWN_PRIVATE_TURN_MESSAGE "This server has just become private and you are not on its list. Pick another server on renown.tf"
#define RENOWN_PRIVATE_ALLOW_MAX 64
#define RENOWN_PRIVATE_ADVERT_CVAR "sv_allow_server_adverisement_to_master_server"

bool g_RenownPrivate;
StringMap g_RenownPrivateAllow;
// The advertisement setting before Renown hid the server; -1 when it did not.
int g_RenownPrivateAdvertSaved = -1;
bool g_RenownPrivateAdvertMissingLogged;

void InitRenownPrivateServer()
{
    g_RenownPrivateAllow = new StringMap();
}

bool IsRenownSteamId64(const char[] steamId)
{
    if (strlen(steamId) != 17)
    {
        return false;
    }
    for (int index = 0; index < 17; index++)
    {
        if (steamId[index] < '0' || steamId[index] > '9')
        {
            return false;
        }
    }
    return true;
}

// Empties the list and sets public or private. Add the list after it.
void SetRenownServerAccess(bool isPrivate)
{
    g_RenownPrivateAllow.Clear();
    if (isPrivate != g_RenownPrivate)
    {
        LogMessage("Renown: this server is %s now", isPrivate ? "private" : "public");
    }
    g_RenownPrivate = isPrivate;
    ApplyRenownPrivateBrowser();
}

bool AllowRenownPrivatePlayer(const char[] steamId)
{
    if (!IsRenownSteamId64(steamId) || g_RenownPrivateAllow.Size >= RENOWN_PRIVATE_ALLOW_MAX)
    {
        return false;
    }
    g_RenownPrivateAllow.SetValue(steamId, true);
    return true;
}

// Whether a player with this SteamID64 may play here.
bool RenownPrivateServerAdmits(const char[] steamId)
{
    if (!g_RenownPrivate)
    {
        return true;
    }
    return IsRenownSteamId64(steamId) && g_RenownPrivateAllow.ContainsKey(steamId);
}

// OnClientAuthorized. Bots, SourceTV and the replay are never turned away.
// Returns true when the player was kicked.
bool CheckRenownPrivateAdmission(int client, const char[] message = RENOWN_PRIVATE_KICK_MESSAGE)
{
    if (!g_RenownPrivate || client < 1 || client > MaxClients || !IsClientConnected(client) || IsFakeClient(client) || IsClientSourceTV(client) || IsClientReplay(client))
    {
        return false;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        steamId[0] = '\0';
    }
    if (RenownPrivateServerAdmits(steamId))
    {
        return false;
    }
    RenownTrace("private_kick", "client=%d steam=%s", client, steamId);
    KickClient(client, "%s", message);
    return true;
}

// Whether those already on have to be on the list, right after an answer:
// only when it made a public server private, with a list, while nobody plays
// and no slot is held (a crew that is loading the next map holds slots).
bool IsRenownPrivateTurn(bool wasPrivate, int playing, bool slotsHeld)
{
    return !wasPrivate && g_RenownPrivate && g_RenownPrivateAllow.Size > 0 && playing == 0 && !slotsHeld;
}

// Turns away everyone in the game who is not on the list. A client Steam has
// not confirmed yet is checked when it does (OnClientAuthorized).
void TurnAwayRenownPrivateStrangers()
{
    int turnedAway;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || IsFakeClient(client) || !IsClientAuthorized(client) || IsClientInKickQueue(client))
        {
            continue;
        }
        if (CheckRenownPrivateAdmission(client, RENOWN_PRIVATE_TURN_MESSAGE))
        {
            turnedAway++;
        }
    }
    if (turnedAway > 0)
    {
        LogMessage("Renown: turned away %d not on the list, who were on this server when it became private", turnedAway);
    }
}

// Hides a private server from the server browser and shows it again when it
// is public. What it was before is put back.
void ApplyRenownPrivateBrowser()
{
    ConVar advert = FindConVar(RENOWN_PRIVATE_ADVERT_CVAR);
    if (advert == null)
    {
        if (g_RenownPrivate && !g_RenownPrivateAdvertMissingLogged)
        {
            g_RenownPrivateAdvertMissingLogged = true;
            LogError("Renown: %s is missing, so this private server stays in the server browser (players not on the list are still turned away)", RENOWN_PRIVATE_ADVERT_CVAR);
        }
        return;
    }
    if (g_RenownPrivate)
    {
        if (g_RenownPrivateAdvertSaved == -1)
        {
            g_RenownPrivateAdvertSaved = advert.IntValue;
        }
        advert.SetInt(0);
    }
    else if (g_RenownPrivateAdvertSaved != -1)
    {
        advert.SetInt(g_RenownPrivateAdvertSaved);
        g_RenownPrivateAdvertSaved = -1;
    }
}

// OnPluginEnd: the server is advertised again as it was.
void RestoreRenownPrivateBrowser()
{
    ConVar advert = FindConVar(RENOWN_PRIVATE_ADVERT_CVAR);
    if (advert != null && g_RenownPrivateAdvertSaved != -1)
    {
        advert.SetInt(g_RenownPrivateAdvertSaved);
    }
    g_RenownPrivateAdvertSaved = -1;
}

#if defined _ripext_included_
// The heartbeat answer. Without "private" (an API older than private
// servers, or one that could not read the flag) the server stays as it is.
// Returns true when those already on were checked against the list.
bool ApplyRenownServerAccessAnswer(JSONObject root)
{
    if (root == null || !root.HasKey("private"))
    {
        return false;
    }
    bool wasPrivate = g_RenownPrivate;
    bool isPrivate = root.GetBool("private");
    SetRenownServerAccess(isPrivate);
    if (!isPrivate || !HasRenownJsonValue(root, "allow"))
    {
        return false;
    }
    JSONArray allow = view_as<JSONArray>(root.Get("allow"));
    if (allow == null)
    {
        return false;
    }
    char steamId[32];
    for (int index = 0; index < allow.Length; index++)
    {
        if (allow.GetString(index, steamId, sizeof(steamId)))
        {
            AllowRenownPrivatePlayer(steamId);
        }
    }
    delete allow;
    // A workshop mission does not start with a stranger on, and leaves them
    // alone (player_mission.inc).
    if (HasRenownJsonValue(root, "workshop") || !IsRenownPrivateTurn(wasPrivate, CountRenownHeartbeatPlayers(), IsRenownCrewHoldActive() || HasRenownSeatHolds()))
    {
        return false;
    }
    TurnAwayRenownPrivateStrangers();
    return true;
}
#endif

#if defined RENOWN_TESTS
#if defined _ripext_included_
// One heartbeat answer; `mercs` is how many the list names, -1 for no list.
bool AnswerRenownPrivateTest(bool isPrivate, int mercs, bool workshop = false)
{
    JSONObject answer = new JSONObject();
    answer.SetBool("private", isPrivate);
    if (mercs >= 0)
    {
        JSONArray allow = new JSONArray();
        if (mercs > 0)
        {
            allow.PushString("76561190000000003");
        }
        answer.Set("allow", allow);
        delete allow;
    }
    if (workshop)
    {
        JSONObject order = new JSONObject();
        answer.Set("workshop", order);
        delete order;
    }
    bool turned = ApplyRenownServerAccessAnswer(answer);
    delete answer;
    return turned;
}
#endif

// A public server that turns private: when those already on are checked.
void CheckRenownPrivateTurn()
{
    bool savedPrivate = g_RenownPrivate;
    StringMap savedAllow = g_RenownPrivateAllow.Clone();
    int savedAdvert = g_RenownPrivateAdvertSaved;

    SetRenownServerAccess(true);
    bool noList = IsRenownPrivateTurn(false, 0, false);
    AllowRenownPrivatePlayer("76561190000000001");
    bool turn = IsRenownPrivateTurn(false, 0, false);
    bool already = IsRenownPrivateTurn(true, 0, false);
    bool playing = IsRenownPrivateTurn(false, 1, false);
    bool held = IsRenownPrivateTurn(false, 0, true);
    SetRenownServerAccess(false);
    AllowRenownPrivatePlayer("76561190000000001");
    bool stillPublic = IsRenownPrivateTurn(false, 0, false);

#if defined _ripext_included_
    // The answers themselves. Not with a real player on: they would be
    // turned away. A slot another check holds would hide the turn.
    bool answers = CountRenownPlaylistHumans() == 0 && !IsRenownCrewHoldActive() && !HasRenownSeatHolds();
    bool answerTurn, answerAgain, answerNoList, answerEmpty, answerWorkshop;
    if (answers)
    {
        AnswerRenownPrivateTest(false, 0);
        answerTurn = AnswerRenownPrivateTest(true, 1);
        answerAgain = AnswerRenownPrivateTest(true, 1);
        AnswerRenownPrivateTest(false, 0);
        answerNoList = AnswerRenownPrivateTest(true, -1);
        AnswerRenownPrivateTest(false, 0);
        answerEmpty = AnswerRenownPrivateTest(true, 0);
        AnswerRenownPrivateTest(false, 0);
        answerWorkshop = AnswerRenownPrivateTest(true, 1, true);
    }
#endif

    // Put it back.
    SetRenownServerAccess(savedPrivate);
    delete g_RenownPrivateAllow;
    g_RenownPrivateAllow = savedAllow;
    g_RenownPrivateAdvertSaved = savedAdvert;

    AssertTrue("turned private, nobody plays: those on are checked", turn);
    AssertFalse("turned private without a list: nobody is", noList);
    AssertFalse("private already: nobody is", already);
    AssertFalse("turned private with a merc playing: nobody is", playing);
    AssertFalse("turned private with a slot held: nobody is", held);
    AssertFalse("public: nobody is", stillPublic);
#if defined _ripext_included_
    if (!answers)
    {
        PrintToServer("[RENOWN TEST] private server: a player is on or a slot is held; the answers that turn it private were not checked");
        return;
    }
    AssertTrue("answer: public to private checks those on", answerTurn);
    AssertFalse("answer: private again does not", answerAgain);
    AssertFalse("answer: private without a list does not", answerNoList);
    AssertFalse("answer: private with an empty list does not", answerEmpty);
    AssertFalse("answer: private for a workshop mission does not", answerWorkshop);
#endif
}

public void RenownTest_PrivateServer()
{
    bool savedPrivate = g_RenownPrivate;
    StringMap savedAllow = g_RenownPrivateAllow.Clone();
    int savedAdvert = g_RenownPrivateAdvertSaved;
    ConVar advert = FindConVar(RENOWN_PRIVATE_ADVERT_CVAR);
    int advertBefore = advert != null ? advert.IntValue : -1;

    // Public: nobody is turned away, listed or not.
    SetRenownServerAccess(false);
    bool publicStranger = RenownPrivateServerAdmits("76561190000000009");
    bool publicNoId = RenownPrivateServerAdmits("");
    int advertPublic = advert != null ? advert.IntValue : -1;

    // Private with an owner and one friend.
    SetRenownServerAccess(true);
    bool addedOwner = AllowRenownPrivatePlayer("76561190000000001");
    AllowRenownPrivatePlayer("76561190000000002");
    bool addedJunk = AllowRenownPrivatePlayer("STEAM_0:1:1");
    bool privateOwner = RenownPrivateServerAdmits("76561190000000001");
    bool privateFriend = RenownPrivateServerAdmits("76561190000000002");
    bool privateStranger = RenownPrivateServerAdmits("76561190000000009");
    bool privateNoId = RenownPrivateServerAdmits("");
    int advertPrivate = advert != null ? advert.IntValue : -1;
    // A bot is never kicked, even on a private server.
    int bot = CreateFakeClient("Renown Test Private Bot");
    bool botKicked = bot > 0 && CheckRenownPrivateAdmission(bot);
    if (bot > 0)
    {
        KickClient(bot, "Renown test");
    }

#if defined _ripext_included_
    // The heartbeat answer: private with a list, then public again.
    JSONObject answer = new JSONObject();
    answer.SetBool("private", true);
    JSONArray allow = new JSONArray();
    allow.PushString("76561190000000003");
    answer.Set("allow", allow);
    delete allow;
    ApplyRenownServerAccessAnswer(answer);
    bool answerListed = RenownPrivateServerAdmits("76561190000000003");
    bool answerOldList = RenownPrivateServerAdmits("76561190000000001");
    delete answer;
    JSONObject older = new JSONObject();
    older.SetBool("accepted", true);
    ApplyRenownServerAccessAnswer(older);
    bool olderKeeps = g_RenownPrivate;
    delete older;
    JSONObject open = new JSONObject();
    open.SetBool("private", false);
    ApplyRenownServerAccessAnswer(open);
    bool answerPublic = RenownPrivateServerAdmits("76561190000000009");
    delete open;
#endif

    // Put it back.
    SetRenownServerAccess(savedPrivate);
    delete g_RenownPrivateAllow;
    g_RenownPrivateAllow = savedAllow;
    g_RenownPrivateAdvertSaved = savedAdvert;
    int advertAfter = advert != null ? advert.IntValue : -1;

    AssertTrue("public: a stranger may join", publicStranger);
    AssertTrue("public: even without a Steam ID", publicNoId);
    AssertTrue("private: the owner may join", privateOwner);
    AssertTrue("private: a listed friend may join", privateFriend);
    AssertFalse("private: a stranger is kicked", privateStranger);
    AssertFalse("private: no Steam ID is kicked", privateNoId);
    AssertTrue("a SteamID64 is listed", addedOwner);
    AssertFalse("anything else is not", addedJunk);
    AssertFalse("a bot is never kicked", botKicked);
    if (advert == null || savedPrivate)
    {
        PrintToServer("[RENOWN TEST] private server: %s is missing or this server is private; the browser part was not checked", RENOWN_PRIVATE_ADVERT_CVAR);
    }
    else
    {
        AssertEq("private: not advertised", advertPrivate, 0);
        AssertEq("public: advertised as before", advertPublic, advertBefore);
        AssertEq("afterwards: as before", advertAfter, advertBefore);
    }
#if defined _ripext_included_
    AssertTrue("answer: the listed player may join", answerListed);
    AssertFalse("answer: the list is replaced", answerOldList);
    AssertTrue("answer without the field: stays private", olderKeeps);
    AssertTrue("answer public: anyone may join", answerPublic);
#endif
    CheckRenownPrivateTurn();
}
#endif
