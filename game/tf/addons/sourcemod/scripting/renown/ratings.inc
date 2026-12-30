#if defined _RENOWN_RATINGS_INCLUDED
    #endinput
#endif
#define _RENOWN_RATINGS_INCLUDED

// End-of-match rating: a few seconds after a run ends, every merc is asked
// two things, one after the other, each with Very good, Good or Bad: how the
// match was (how it went, the players), then how the mission was (the map,
// mission and mode). The match answer is sent at once, so skipping the second
// question keeps it. The answers go to the API with the run's map, mission,
// playlist and modifiers, one of each per merc and run; rating again replaces
// them. !rate asks again for a while after the run, to rate late or change
// an answer. Neither question names the next map, and the wave line leaves
// it out while a run can be rated (playlist_notices.inc).

#define RENOWN_RATING_DELAY 4.0
#define RENOWN_RATING_MENU_SECONDS 30
// How long after a run ends it can still be rated with !rate.
#define RENOWN_RATING_WINDOW 180

char g_RatingIds[3][] = { "very_good", "good", "bad" };
char g_RatingLabels[3][] = { "Very good", "Good", "Bad" };

// The run that ended last, as it was when it ended.
char g_RatingRunId[64];
char g_RatingMap[PLATFORM_MAX_PATH];
char g_RatingMission[RENOWN_MAX_RUN_MISSION];
char g_RatingMode[24];
char g_RatingPlaylist[32];
// "Blitz: Rottenburg", what the second question is about.
char g_RatingMissionLabel[128];
int g_RatingModifierBits;
bool g_RatingCompleted;
int g_RatingWave;
int g_RatingOpenUntil;
// What each merc answered for the run above, by user id: -1 none.
int g_RatingGiven[MAXPLAYERS + 1] = { -1, ... };
int g_RatingMissionGiven[MAXPLAYERS + 1] = { -1, ... };
int g_RatingUserId[MAXPLAYERS + 1];
// Who has a question open now, by user id: the map waits for them a little
// (end_screen.inc).
int g_RatingMenuUserId[MAXPLAYERS + 1];

void InitRenownRatings()
{
    RegConsoleCmd("sm_rate", CommandRenownRate, "Rate the match that just ended and its mission: very good, good or bad");
}

// Called by FinishRenownRun once the run is over.
void OnRenownMatchRatingRunEnded(bool completed)
{
    if (IsRenownPlayerMissionMap())
    {
        // The site has no run to rate (player_mission.inc).
        g_RatingRunId[0] = '\0';
        g_RatingOpenUntil = 0;
        return;
    }
    strcopy(g_RatingRunId, sizeof(g_RatingRunId), g_RunId);
    strcopy(g_RatingMap, sizeof(g_RatingMap), g_CurrentMap);
    strcopy(g_RatingMission, sizeof(g_RatingMission), g_CurrentMission);
    strcopy(g_RatingMode, sizeof(g_RatingMode), GetModeName());
    g_RatingPlaylist[0] = '\0';
    if (g_PlaylistActive && g_Playlist.playlist >= 0 && g_Playlist.playlist < RENOWN_PLAYLIST_COUNT)
    {
        strcopy(g_RatingPlaylist, sizeof(g_RatingPlaylist), g_RenownPlaylistIds[g_Playlist.playlist]);
        FormatEx(g_RatingMissionLabel, sizeof(g_RatingMissionLabel), "%s: %s", g_RenownPlaylistLabels[g_Playlist.playlist], g_Playlist.title[0] != '\0' ? g_Playlist.title : g_CurrentMap);
    }
    else
    {
        FormatEx(g_RatingMissionLabel, sizeof(g_RatingMissionLabel), "%s: %s", GetModeDisplayName(), g_CurrentMap);
    }
    g_RatingModifierBits = g_RenownModifierBits;
    g_RatingCompleted = completed;
    g_RatingWave = g_RunBestWave;
    g_RatingOpenUntil = GetTime() + RENOWN_RATING_WINDOW;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RatingGiven[client] = -1;
        g_RatingMissionGiven[client] = -1;
        g_RatingUserId[client] = 0;
    }
    // With the end screen on, each merc is asked when they close it
    // (end_screen.inc), so the menu never sits behind the window.
    if (g_RatingRunId[0] != '\0' && !GetConVarBool(g_CvarEndScreen))
    {
        CreateTimer(RENOWN_RATING_DELAY, Timer_RenownRatingAsk, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

bool HasRenownRated(int client)
{
    return g_RatingGiven[client] >= 0 && g_RatingUserId[client] == GetClientUserId(client);
}

bool IsRenownRatingMenuOpen(int client)
{
    return client >= 1 && client <= MaxClients && g_RatingMenuUserId[client] != 0
        && IsClientInGame(client) && g_RatingMenuUserId[client] == GetClientUserId(client);
}

public Action Timer_RenownRatingAsk(Handle timer)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
        {
            ShowRenownRatingMenu(client);
        }
    }
    return Plugin_Stop;
}

bool IsRenownRatingOpen()
{
    return g_RatingRunId[0] != '\0' && GetTime() <= g_RatingOpenUntil;
}

// The first question: the match.
void ShowRenownRatingMenu(int client)
{
    char title[192];
    FormatRenownRatingTitle(title, sizeof(title), false);
    ShowRenownRatingQuestion(client, title, MenuHandler_RenownRating);
}

// The second question: the mission. Closing it keeps the match answer.
void ShowRenownMissionRatingMenu(int client)
{
    char title[192];
    FormatRenownRatingTitle(title, sizeof(title), true);
    ShowRenownRatingQuestion(client, title, MenuHandler_RenownMissionRating);
}

void FormatRenownRatingTitle(char[] title, int maxlen, bool mission)
{
    if (mission)
    {
        FormatEx(title, maxlen, "How was the mission?\nThe map, mission and mode\n%s\n ", g_RatingMissionLabel);
        return;
    }
    FormatEx(title, maxlen, "How was the match?\nHow it went and the players\n%s, wave %d\n ", g_RatingCompleted ? "Mission complete" : "Run over", g_RatingWave);
}

void ShowRenownRatingQuestion(int client, const char[] title, MenuHandler handler)
{
    Menu menu = new Menu(handler);
    menu.SetTitle("%s", title);
    for (int index = 0; index < sizeof(g_RatingIds); index++)
    {
        menu.AddItem(g_RatingIds[index], g_RatingLabels[index]);
    }
    menu.ExitButton = true;
    // A question still open is closed by Display, so it is noted after. A bot
    // sees no menu.
    bool shown = menu.Display(client, RENOWN_RATING_MENU_SECONDS);
    g_RatingMenuUserId[client] = shown ? GetClientUserId(client) : 0;
}

// The answer picked in either menu, or -1.
int ReadRenownRatingItem(Menu menu, int item)
{
    char id[16];
    if (!menu.GetItem(item, id, sizeof(id)))
    {
        return -1;
    }
    for (int index = 0; index < sizeof(g_RatingIds); index++)
    {
        if (StrEqual(id, g_RatingIds[index]))
        {
            return index;
        }
    }
    return -1;
}

// Keeps a merc's match answer. A mission answer they gave before stays; one
// from another merc who had the slot goes.
void SetRenownMatchAnswer(int client, int answer)
{
    if (!HasRenownRated(client))
    {
        g_RatingMissionGiven[client] = -1;
    }
    g_RatingGiven[client] = answer;
    g_RatingUserId[client] = GetClientUserId(client);
}

public int MenuHandler_RenownRating(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    // Answered, closed, timed out, or the merc left.
    g_RatingMenuUserId[client] = 0;
    if (action != MenuAction_Select || !IsRenownPlayer(client) || !IsRenownRatingOpen())
    {
        return 0;
    }
    int answer = ReadRenownRatingItem(menu, item);
    if (answer >= 0)
    {
        SetRenownMatchAnswer(client, answer);
        SendRenownMatchRating(client);
        RenownChat(client, "Match rated {value}%s{reset}, {cmd}!rate{reset} to change it", g_RatingLabels[answer]);
        ShowRenownMissionRatingMenu(client);
    }
    return 0;
}

public int MenuHandler_RenownMissionRating(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    g_RatingMenuUserId[client] = 0;
    // Without a match answer another run ended since: this menu is stale.
    if (action != MenuAction_Select || !IsRenownPlayer(client) || !IsRenownRatingOpen() || !HasRenownRated(client))
    {
        return 0;
    }
    int answer = ReadRenownRatingItem(menu, item);
    if (answer >= 0)
    {
        g_RatingMissionGiven[client] = answer;
        SendRenownMatchRating(client);
        RenownChat(client, "Mission rated {value}%s{reset}, {cmd}!rate{reset} to change it", g_RatingLabels[answer]);
    }
    return 0;
}

public Action CommandRenownRate(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!rate"))
    {
        return Plugin_Handled;
    }
    if (!IsRenownRatingOpen())
    {
        RenownChat(client, "{error}No match to rate{reset} until the next one ends");
        return Plugin_Handled;
    }
    ShowRenownRatingMenu(client);
    return Plugin_Handled;
}

// Lower case, and characters the API does not take become "-" or "_".
void CleanRenownRatingText(char[] text, bool dashes)
{
    for (int index = 0; text[index] != '\0'; index++)
    {
        char current = view_as<char>(CharToLower(text[index]));
        bool ok = (current >= 'a' && current <= 'z') || (current >= '0' && current <= '9') || current == '_' || (dashes && current == '-');
        if (ok)
        {
            text[index] = current;
        }
        else if (dashes)
        {
            text[index] = '-';
        }
        else
        {
            text[index] = '_';
        }
    }
}

// Sends what the merc has answered so far: the match, and the mission once
// they rated it.
void SendRenownMatchRating(int client)
{
    int matchAnswer = g_RatingGiven[client];
    int missionAnswer = g_RatingMissionGiven[client];
    if (matchAnswer < 0)
    {
        return;
    }
    LogMessage("Renown rating for run %s: match %s, mission %s", g_RatingRunId, g_RatingIds[matchAnswer], missionAnswer >= 0 ? g_RatingIds[missionAnswer] : "not answered");
#if defined _ripext_included_
    char url[256], token[256], serverId[64], steamId[32];
    if (!GetRenownServerEndpoint("/match-rating", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }

    char runId[64], map[PLATFORM_MAX_PATH], mission[RENOWN_MAX_RUN_MISSION];
    strcopy(runId, sizeof(runId), g_RatingRunId);
    CleanRenownRatingText(runId, true);
    strcopy(map, sizeof(map), g_RatingMap);
    CleanRenownRatingText(map, false);
    strcopy(mission, sizeof(mission), g_RatingMission);
    CleanRenownRatingText(mission, true);

    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("runId", runId);
    payload.SetString("map", map);
    payload.SetString("mission", mission);
    payload.SetString("mode", g_RatingMode);
    payload.SetString("playlist", g_RatingPlaylist);
    JSONArray modifiers = new JSONArray();
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if ((g_RatingModifierBits & (1 << index)) != 0)
        {
            modifiers.PushString(g_RenownModifierIds[index]);
        }
    }
    int bots = RenownBotsLevel(g_RatingModifierBits);
    if (bots > 1)
    {
        char botsId[16];
        FormatRenownBotsId(bots, botsId, sizeof(botsId));
        modifiers.PushString(botsId);
    }
    payload.Set("modifiers", modifiers);
    delete modifiers;
    payload.SetBool("completed", g_RatingCompleted);
    payload.SetInt("wave", g_RatingWave);
    SetRenownRatingAnswers(payload, matchAnswer, missionAnswer);
    payload.SetString("syncedAt", GetIsoTimestamp());
    StartRenownRatingSend(payload);
#endif
}

#if defined _ripext_included_
// "missionRating" always goes along, empty until it is answered: that tells
// the API "rating" is about the match alone. Without the field it counts for
// both, as it did when there was one question.
void SetRenownRatingAnswers(JSONObject payload, int matchAnswer, int missionAnswer)
{
    payload.SetString("rating", g_RatingIds[matchAnswer]);
    payload.SetString("missionRating", missionAnswer >= 0 ? g_RatingIds[missionAnswer] : "");
}

RenownApiOutage g_RatingSendOutage;
int g_RatingSendSerial;
// Steam ID to the serial of that merc's newest rating.
StringMap g_RatingNewest;

// Sends a rating, again while the API restarts. Takes over the payload.
void StartRenownRatingSend(JSONObject payload)
{
    PostRenownMatchRating(PackRenownRating(payload, GetTime()));
}

DataPack PackRenownRating(JSONObject payload, int now)
{
    if (g_RatingNewest == null)
    {
        g_RatingNewest = new StringMap();
    }
    char steamId[32];
    payload.GetString("steamId", steamId, sizeof(steamId));
    g_RatingNewest.SetValue(steamId, ++g_RatingSendSerial);
    DataPack rating = new DataPack();
    rating.WriteCell(g_RatingSendSerial);
    rating.WriteCell(now);
    rating.WriteCell(payload);
    return rating;
}

JSONObject GetRenownRatingPayload(DataPack rating)
{
    rating.Reset();
    rating.ReadCell();
    rating.ReadCell();
    return view_as<JSONObject>(rating.ReadCell());
}

void DropRenownRating(DataPack rating)
{
    JSONObject payload = GetRenownRatingPayload(rating);
    delete payload;
    delete rating;
}

// Seconds until a rating that met a restart goes again. -1 when the API would
// find it too old by then, or when the merc has changed the answer since: the
// old one must not land on top of the new one.
float GetRenownRatingResendDelay(DataPack rating, int now)
{
    char steamId[32];
    GetRenownRatingPayload(rating).GetString("steamId", steamId, sizeof(steamId));
    rating.Reset();
    int serial = rating.ReadCell();
    int ratedAt = rating.ReadCell();
    int newest;
    g_RatingNewest.GetValue(steamId, newest);
    return serial == newest ? GetRenownTimerResendDelay(g_RatingSendOutage, ratedAt, now) : -1.0;
}

void PostRenownMatchRating(DataPack rating)
{
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/match-rating", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        DropRenownRating(rating);
        return;
    }
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(GetRenownRatingPayload(rating), OnRenownMatchRatingResponse, rating);
}

public void OnRenownMatchRatingResponse(HTTPResponse response, any data)
{
    DataPack rating = view_as<DataPack>(data);
    JSONObject payload = GetRenownRatingPayload(rating);
    // An API from before the second question refuses the field it does not
    // know: it gets the match answer alone, as its one rating.
    if (response.Status == HTTPStatus_BadRequest && payload.HasKey("missionRating"))
    {
        LogMessage("Renown rating: the API refused the two answers, sending the match rating alone");
        payload.Remove("missionRating");
        PostRenownMatchRating(rating);
        return;
    }
    if (NoteRenownApiRestart(g_RatingSendOutage, response, "match rating"))
    {
        float delay = GetRenownRatingResendDelay(rating, GetTime());
        if (delay > 0.0)
        {
            // Not on the map: the vote for the next map follows the rating.
            CreateTimer(delay, Timer_RenownRatingAgain, rating);
            return;
        }
    }
    else
    {
        NoteRenownApiBack(g_RatingSendOutage, "match rating");
        if (response.Status != HTTPStatus_Accepted)
        {
            LogError("Renown match rating was refused with HTTP status %d", response.Status);
        }
    }
    DropRenownRating(rating);
}

public Action Timer_RenownRatingAgain(Handle timer, DataPack rating)
{
    PostRenownMatchRating(rating);
    return Plugin_Stop;
}
#endif

#include "renown/ratings_tests.inc"
