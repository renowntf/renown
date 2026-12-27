#if defined _RENOWN_RATINGS_INCLUDED
    #endinput
#endif
#define _RENOWN_RATINGS_INCLUDED

// End-of-match rating: a few seconds after a run ends, every merc is asked
// "How was that match?" with Very good, Good or Bad. The answer goes to the
// API with the run's map, mission, playlist and modifiers, one per merc and
// run; rating again replaces it. !rate opens the menu again for a while
// after the run, to rate late or change the answer.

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
int g_RatingModifierBits;
bool g_RatingCompleted;
int g_RatingWave;
int g_RatingOpenUntil;
// The rating each merc gave the run above, by user id: -1 none.
int g_RatingGiven[MAXPLAYERS + 1] = { -1, ... };
int g_RatingUserId[MAXPLAYERS + 1];

void InitRenownRatings()
{
    RegConsoleCmd("sm_rate", CommandRenownRate, "Rate the match that just ended: very good, good or bad");
}

// Called by FinishRenownRun once the run is over.
void OnRenownMatchRatingRunEnded(bool completed)
{
    strcopy(g_RatingRunId, sizeof(g_RatingRunId), g_RunId);
    strcopy(g_RatingMap, sizeof(g_RatingMap), g_CurrentMap);
    strcopy(g_RatingMission, sizeof(g_RatingMission), g_CurrentMission);
    strcopy(g_RatingMode, sizeof(g_RatingMode), GetModeName());
    g_RatingPlaylist[0] = '\0';
    if (g_PlaylistActive && g_Playlist.playlist >= 0 && g_Playlist.playlist < RENOWN_PLAYLIST_COUNT)
    {
        strcopy(g_RatingPlaylist, sizeof(g_RatingPlaylist), g_RenownPlaylistIds[g_Playlist.playlist]);
    }
    g_RatingModifierBits = g_RenownModifierBits;
    g_RatingCompleted = completed;
    g_RatingWave = g_RunBestWave;
    g_RatingOpenUntil = GetTime() + RENOWN_RATING_WINDOW;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RatingGiven[client] = -1;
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

void ShowRenownRatingMenu(int client)
{
    Menu menu = new Menu(MenuHandler_RenownRating);
    menu.SetTitle("How was that match?\n%s, wave %d\n ", g_RatingCompleted ? "Mission complete" : "Run over", g_RatingWave);
    for (int index = 0; index < sizeof(g_RatingIds); index++)
    {
        menu.AddItem(g_RatingIds[index], g_RatingLabels[index]);
    }
    menu.ExitButton = true;
    menu.Display(client, RENOWN_RATING_MENU_SECONDS);
}

public int MenuHandler_RenownRating(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client) || !IsRenownRatingOpen())
    {
        return 0;
    }
    char id[16];
    if (!menu.GetItem(item, id, sizeof(id)))
    {
        return 0;
    }
    for (int index = 0; index < sizeof(g_RatingIds); index++)
    {
        if (StrEqual(id, g_RatingIds[index]))
        {
            g_RatingGiven[client] = index;
            g_RatingUserId[client] = GetClientUserId(client);
            SendRenownMatchRating(client, index);
            RenownChat(client, "Rated {value}%s{reset}, {cmd}!rate{reset} to change it", g_RatingLabels[index]);
            break;
        }
    }
    return 0;
}

public Action CommandRenownRate(int client, int args)
{
    if (client < 1 || !IsRenownPlayer(client))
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

void SendRenownMatchRating(int client, int rating)
{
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
    payload.SetString("rating", g_RatingIds[rating]);
    payload.SetString("syncedAt", GetIsoTimestamp());

    HTTPRequest request = NewRenownServerRequest(url, token);
    request.Post(payload, OnRenownMatchRatingResponse);
    delete payload;
#else
    LogMessage("Renown match rating (not sent, no HTTP): %N rated %s %s", client, g_RatingRunId, g_RatingIds[rating]);
#endif
}

#if defined _ripext_included_
public void OnRenownMatchRatingResponse(HTTPResponse response, any data)
{
    if (response.Status != HTTPStatus_Accepted)
    {
        LogError("Renown match rating was refused with HTTP status %d", response.Status);
    }
}
#endif
