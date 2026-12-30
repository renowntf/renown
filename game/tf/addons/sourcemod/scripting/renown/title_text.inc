#if defined _RENOWN_TITLE_TEXT_INCLUDED
    #endinput
#endif
#define _RENOWN_TITLE_TEXT_INCLUDED

// The title a merc wears, in text over their head (renowntf/renown#282). The
// text is TF2's own (world_text.inc), in the title's quality colour as in
// chat, and the title comes from the merc's look (cosmetics_chat.inc).
//
// One entity for each merc who wears a title, and only while it may be seen:
// it is removed when they die, cloak, disguise, change team or leave, and made
// again when they are back. The SetTransmit hook asks for every other player
// on every update, so a Spy is never given away in the time before the timer
// looks again. The wearer never gets their own text, nor does somebody who
// watches through their eyes.
//
// Another feature that wants its own words there calls SetRenownOverheadText.
//
// Included from cosmetics.inc.

#define RENOWN_TITLE_TEXT_TICK 0.25
#define RENOWN_TITLE_TEXT_NAME "renown_title_text"
// Closer than this (units) the text would only fill the screen.
#define RENOWN_TITLE_TEXT_NEAR 64.0
// TF2's m_iObserverMode of somebody who looks through a player's eyes.
#define RENOWN_TITLE_TEXT_IN_EYE 4
// Gold, TF2's Unique colour.
#define RENOWN_TITLE_TEXT_COLOR "FFD700"

ConVar g_CvarTitleText;
ConVar g_CvarTitleTextSize;
ConVar g_CvarTitleTextGap;
ConVar g_CvarTitleTextRange;
// No new text before this engine time: the map had too few free edicts.
float g_TitleTextRetryAt;
// The entity as a reference (0: none), and what it shows.
int g_TitleTextRef[MAXPLAYERS + 1];
char g_TitleTextShown[MAXPLAYERS + 1][RENOWN_COSMETIC_TITLE_LENGTH];
char g_TitleTextHex[MAXPLAYERS + 1][8];
float g_TitleTextSize[MAXPLAYERS + 1];
float g_TitleTextHeight[MAXPLAYERS + 1];
// The merc in this slot, so nothing goes on to the next one.
int g_TitleTextUser[MAXPLAYERS + 1];
// Words from another feature, shown instead of the title.
char g_TitleTextSet[MAXPLAYERS + 1][RENOWN_COSMETIC_TITLE_LENGTH];
char g_TitleTextSetHex[MAXPLAYERS + 1][8];
// [merc][viewer]: near enough, and not through the merc's own eyes.
bool g_TitleTextSees[MAXPLAYERS + 1][MAXPLAYERS + 1];
// The text went to another player, and the text its log line was written for.
bool g_TitleTextSent[MAXPLAYERS + 1];
char g_TitleTextLogged[MAXPLAYERS + 1][RENOWN_COSMETIC_TITLE_LENGTH];
// Entity index -> merc, for the SetTransmit hook.
int g_TitleTextOwner[2049];

void InitRenownTitleText()
{
    g_CvarTitleText = CreateConVar("renown_title_text", "1", "A merc's title in text over their head (0: off)", _, true, 0.0, true, 1.0);
    g_CvarTitleTextSize = CreateConVar("renown_title_text_size", "7.5", "The text size of a title over a merc's head, in units", _, true, 1.0, true, 50.0);
    g_CvarTitleTextGap = CreateConVar("renown_title_text_gap", "6", "Units between a merc's head and their title", _, true, 0.0, true, 100.0);
    g_CvarTitleTextRange = CreateConVar("renown_title_text_range", "2500", "A title is not shown to players farther away than this, in units", _, true, 100.0, true, 10000.0);
    HookEvent("player_death", Event_RenownTitleTextGone);
    HookEvent("player_team", Event_RenownTitleTextGone);
    HookEvent("player_disconnect", Event_RenownTitleTextLeft);
    // Runs on over map changes, so there is no handle to keep.
    CreateTimer(RENOWN_TITLE_TEXT_TICK, Timer_RenownTitleText, _, TIMER_REPEAT);
}

// ---- For other features ----------------------------------------------------------

// Shows these words over a merc's head instead of their title, in this
// "RRGGBB" colour, until they leave. "" gives them their own title back. The
// same rules hold: not to themself, not while dead, cloaked or disguised.
stock void SetRenownOverheadText(int client, const char[] text, const char[] hex = RENOWN_TITLE_TEXT_COLOR)
{
    if (client < 1 || client > MaxClients || !IsClientConnected(client))
    {
        return;
    }
    CheckRenownTitleTextUser(client);
    strcopy(g_TitleTextSet[client], sizeof(g_TitleTextSet[]), text);
    StripRenownCosmeticControls(g_TitleTextSet[client]);
    strcopy(g_TitleTextSetHex[client], sizeof(g_TitleTextSetHex[]), hex[0] != '\0' ? hex : RENOWN_TITLE_TEXT_COLOR);
}

// ---- Rules -----------------------------------------------------------------------
// Pure, so the test build checks them (title_text_tests.inc).

// "RRGGBB" to a colour. Anything else is gold.
void ReadRenownTitleTextColor(const char[] hex, int color[3])
{
    char clean[8];
    if (!ParseRenownCosmeticPaint(hex, clean, sizeof(clean)) || StrEqual(clean, "team"))
    {
        strcopy(clean, sizeof(clean), RENOWN_TITLE_TEXT_COLOR);
    }
    int value = StringToInt(clean, 16);
    color[0] = (value >> 16) & 0xFF;
    color[1] = (value >> 8) & 0xFF;
    color[2] = value & 0xFF;
}

// watched: the player this viewer looks through the eyes of, or 0.
bool SeesRenownTitleText(int owner, int viewer, int watched, float distance, float range)
{
    return viewer != owner && watched != owner && distance >= RENOWN_TITLE_TEXT_NEAR && distance <= range;
}

bool MayShowRenownTitleText(bool alive, int team, bool hidden)
{
    return alive && !hidden && team > view_as<int>(TFTeam_Spectator);
}

// The words over this merc's head: another feature's, else their honour of
// the day (honors.inc), else their title.
bool GetRenownOverheadText(int client, char[] text, int maxlen, char[] hex, int hexLength)
{
    if (g_TitleTextSet[client][0] != '\0')
    {
        strcopy(text, maxlen, g_TitleTextSet[client]);
        strcopy(hex, hexLength, g_TitleTextSetHex[client]);
        return true;
    }
    // An honour held today goes before the equipped title, as in chat.
    if (GetRenownHonorTitle(client, text, maxlen))
    {
        strcopy(hex, hexLength, RENOWN_HONOR_COLOR);
        return true;
    }
    return GetRenownCosmeticTitle(client, text, maxlen, hex, hexLength);
}

// ---- The entity --------------------------------------------------------------------

// The merc's text, or -1. TF2 removes it when a wave starts over, and with the
// merc when they leave the server.
int GetRenownTitleTextEntity(int client)
{
    if (g_TitleTextRef[client] == 0)
    {
        return -1;
    }
    int entity = EntRefToEntIndex(g_TitleTextRef[client]);
    return entity > MaxClients && IsValidEntity(entity) ? entity : -1;
}

int CountRenownTitleTexts()
{
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (GetRenownTitleTextEntity(client) != -1)
        {
            count++;
        }
    }
    return count;
}

void RemoveRenownTitleText(int client)
{
    int entity = GetRenownTitleTextEntity(client);
    if (entity != -1)
    {
        g_TitleTextOwner[entity] = 0;
        RemoveEntity(entity);
    }
    g_TitleTextRef[client] = 0;
    g_TitleTextShown[client][0] = '\0';
    g_TitleTextHex[client][0] = '\0';
    g_TitleTextSize[client] = 0.0;
    g_TitleTextHeight[client] = 0.0;
    g_TitleTextSent[client] = false;
}

// The plugin is unloaded: nobody would take the texts away later.
void RemoveRenownTitleTexts()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        RemoveRenownTitleText(client);
    }
}

void ResetRenownTitleTextClient(int client)
{
    RemoveRenownTitleText(client);
    g_TitleTextUser[client] = 0;
    g_TitleTextSet[client][0] = '\0';
    g_TitleTextSetHex[client][0] = '\0';
    g_TitleTextLogged[client][0] = '\0';
}

void CheckRenownTitleTextUser(int client)
{
    int user = GetClientUserId(client);
    if (g_TitleTextUser[client] != user)
    {
        ResetRenownTitleTextClient(client);
        g_TitleTextUser[client] = user;
    }
}

int MakeRenownTitleText(int client)
{
    RemoveRenownTitleText(client);
    float now = GetEngineTime();
    if (now < g_TitleTextRetryAt)
    {
        return -1;
    }
    int entity = -1;
    if (HasRenownRobotLabelRoom(CountRenownEdicts(), GetMaxEntities(), g_CvarRobotLabelsReserve.IntValue))
    {
        entity = CreateRenownWorldText(RENOWN_TITLE_TEXT_NAME, 1);
    }
    if (entity == -1)
    {
        g_TitleTextRetryAt = now + RENOWN_ROBOT_LABELS_RETRY;
        return -1;
    }
    g_TitleTextRef[client] = EntIndexToEntRef(entity);
    g_TitleTextOwner[entity] = client;
    // Before the text is written, so nobody gets it unasked.
    SDKHook(entity, SDKHook_SetTransmit, OnRenownTitleTextTransmit);
    ParentRenownWorldText(entity, client);
    return entity;
}

// ---- Who sees it -------------------------------------------------------------------

public Action OnRenownTitleTextTransmit(int entity, int viewer)
{
    int client = g_TitleTextOwner[entity];
    if (client < 1 || viewer < 1 || viewer > MaxClients || !g_TitleTextSees[client][viewer])
    {
        return Plugin_Handled;
    }
    // Asked now, not on the timer: a cloak hides the text at once.
    if (!IsClientInGame(client) || !IsPlayerAlive(client) || IsRenownRobotLabelHidden(client))
    {
        return Plugin_Handled;
    }
    g_TitleTextSent[client] = true;
    return Plugin_Continue;
}

int GetRenownWatchedPlayer(int viewer)
{
    if (IsPlayerAlive(viewer) || GetEntProp(viewer, Prop_Send, "m_iObserverMode") != RENOWN_TITLE_TEXT_IN_EYE)
    {
        return 0;
    }
    int target = GetEntPropEnt(viewer, Prop_Send, "m_hObserverTarget");
    return target >= 1 && target <= MaxClients ? target : 0;
}

void FindRenownTitleTextViewers(int client)
{
    float place[3], eyes[3];
    GetClientAbsOrigin(client, place);
    for (int viewer = 1; viewer <= MaxClients; viewer++)
    {
        g_TitleTextSees[client][viewer] = false;
        if (viewer == client || !IsClientInGame(viewer) || IsFakeClient(viewer))
        {
            continue;
        }
        GetClientAbsOrigin(viewer, eyes);
        g_TitleTextSees[client][viewer] = SeesRenownTitleText(client, viewer, GetRenownWatchedPlayer(viewer), GetVectorDistance(place, eyes), g_CvarTitleTextRange.FloatValue);
    }
}

// ---- Upkeep ------------------------------------------------------------------------

public Action Timer_RenownTitleText(Handle timer)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        UpdateRenownTitleText(client);
    }
    return Plugin_Continue;
}

void UpdateRenownTitleText(int client)
{
    if (!IsClientInGame(client) || IsFakeClient(client))
    {
        RemoveRenownTitleText(client);
        return;
    }
    CheckRenownTitleTextUser(client);
    char text[RENOWN_COSMETIC_TITLE_LENGTH], hex[8];
    if (!g_CvarTitleText.BoolValue
        || !MayShowRenownTitleText(IsPlayerAlive(client), GetClientTeam(client), IsRenownRobotLabelHidden(client))
        || !GetRenownOverheadText(client, text, sizeof(text), hex, sizeof(hex)))
    {
        RemoveRenownTitleText(client);
        return;
    }
    int entity = GetRenownTitleTextEntity(client);
    if (entity == -1)
    {
        entity = MakeRenownTitleText(client);
        if (entity == -1)
        {
            return;
        }
    }
    LogRenownTitleText(client);
    FindRenownTitleTextViewers(client);
    DressRenownTitleText(client, entity, text, hex);
    PlaceRenownWorldText(entity, client, g_CvarTitleTextSize.FloatValue, g_CvarTitleTextGap.FloatValue, 1, g_TitleTextSize[client], g_TitleTextHeight[client]);
    // Without this TF2 sends the text to everybody and never asks the hook
    // (heads_props.inc has the story).
    KeepRenownHeadChecked(entity);
}

void DressRenownTitleText(int client, int entity, const char[] text, const char[] hex)
{
    if (!StrEqual(g_TitleTextHex[client], hex))
    {
        strcopy(g_TitleTextHex[client], sizeof(g_TitleTextHex[]), hex);
        int color[3];
        ReadRenownTitleTextColor(hex, color);
        ColorRenownWorldText(entity, color[0], color[1], color[2]);
    }
    if (!StrEqual(g_TitleTextShown[client], text))
    {
        strcopy(g_TitleTextShown[client], sizeof(g_TitleTextShown[]), text);
        g_TitleTextSent[client] = false;
        WriteRenownWorldText(entity, text);
    }
}

// One line for each title of a merc, once TF2 really sent it to another
// player: an entity that nobody gets would look fine from here.
void LogRenownTitleText(int client)
{
    if (!g_TitleTextSent[client] || StrEqual(g_TitleTextLogged[client], g_TitleTextShown[client]))
    {
        return;
    }
    strcopy(g_TitleTextLogged[client], sizeof(g_TitleTextLogged[]), g_TitleTextShown[client]);
    LogMessage("Renown title text: \"%s\" over %N is shown to other players (%d title texts, %d of %d edicts)", g_TitleTextShown[client], client, CountRenownTitleTexts(), CountRenownEdicts(), GetMaxEntities());
}

// Died or changed team. A Dead Ringer Spy "dies" here too, as it should look.
public void Event_RenownTitleTextGone(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0)
    {
        RemoveRenownTitleText(client);
    }
}

public void Event_RenownTitleTextLeft(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0)
    {
        ResetRenownTitleTextClient(client);
    }
}
