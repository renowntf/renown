#if defined _RENOWN_CALLOUTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CALLOUTS_INCLUDED

// !callout (#199): a menu of places on this map. The place a merc picks gets
// TF2's own annotation marker for the squad, with the merc's name and the
// distance, for a few seconds. Nothing is marked unless a merc asks.
//
// Every place is read from the map as it is now, never typed in here:
// - Front, Left flank and Right flank: the arrow holograms the map maker put
//   along the bomb's paths. Front is the arrow nearest the robots' spawn. A
//   flank is the arrow of that side's path farthest from the other path.
// - Bomb hatch or capture zones, control points, Upgrade Stations, the
//   robots' spawn and full health kits: the entities themselves.
// configs/renown_callouts.cfg can name more places for a map; those come
// first. A place the map does not have is left out.

#define RENOWN_CALLOUTS_CONFIG "configs/renown_callouts.cfg"
#define RENOWN_CALLOUTS_ANNOTATION_ID 79000
#define RENOWN_CALLOUTS_MAX 32
#define RENOWN_CALLOUTS_NAME 32
#define RENOWN_CALLOUTS_SECONDS 8.0
#define RENOWN_CALLOUTS_COOLDOWN 10.0
// Two finds this close are one place, whatever they are.
#define RENOWN_CALLOUTS_SAME_SPOT 128.0
// Two finds of one name this close are one place: a map often builds one
// Upgrade Station from several entities.
#define RENOWN_CALLOUTS_SAME_NAME 384.0
// The marker stands above the floor, at about a merc's head.
#define RENOWN_CALLOUTS_RAISE 72.0
#define RENOWN_CALLOUTS_HOLOGRAM "models/props_mvm/robot_hologram.mdl"

// The places found by the last ReadRenownCallouts.
char g_CalloutNames[RENOWN_CALLOUTS_MAX][RENOWN_CALLOUTS_NAME];
float g_CalloutSpots[RENOWN_CALLOUTS_MAX][3];
int g_CalloutCount;
// The merc's marker shows until the first time, !callout works again at the
// second. Game time, so both go with the map.
float g_CalloutUntil[MAXPLAYERS + 1];
float g_CalloutReadyAt[MAXPLAYERS + 1];
// This map's places are in the server log already.
bool g_CalloutLogged;

#include "renown/callouts_places.inc"

void InitRenownCallouts()
{
    RegConsoleCmd("sm_callout", CommandRenownCallout, "Pick a place on the map and mark it for your squad");
    RegConsoleCmd("sm_callouts", CommandRenownCallout, "Pick a place on the map and mark it for your squad");
}

// ---- Markers -----------------------------------------------------------------

// One id per merc who calls out and player who sees it, above the ids of the
// other annotations (the sidequests' start at 78000).
int GetRenownCalloutAnnotationId(int owner, int viewer)
{
    return RENOWN_CALLOUTS_ANNOTATION_ID + owner * (MAXPLAYERS + 1) + viewer;
}

// Shows a merc's marker to the squad and returns how many players got it.
// A new one replaces the merc's last, which has the same ids.
int ShowRenownCallout(int owner, const float spot[3], const char[] text, float now)
{
    int seen = 0;
    for (int viewer = 1; viewer <= MaxClients; viewer++)
    {
        if (IsClientInGame(viewer) && IsRenownLastRobotsViewer(viewer))
        {
            ShowRenownWorldAnnotation(viewer, GetRenownCalloutAnnotationId(owner, viewer), spot, text, RENOWN_CALLOUTS_SECONDS);
            seen++;
        }
    }
    g_CalloutUntil[owner] = now + RENOWN_CALLOUTS_SECONDS;
    g_CalloutReadyAt[owner] = now + RENOWN_CALLOUTS_COOLDOWN;
    return seen;
}

// A merc who leaves takes their marker with them.
void ResetRenownCalloutsClient(int owner)
{
    if (g_CalloutUntil[owner] > GetGameTime())
    {
        for (int viewer = 1; viewer <= MaxClients; viewer++)
        {
            if (viewer != owner && IsClientInGame(viewer) && !IsFakeClient(viewer))
            {
                HideRenownWorldAnnotation(viewer, GetRenownCalloutAnnotationId(owner, viewer));
            }
        }
    }
    g_CalloutUntil[owner] = 0.0;
    g_CalloutReadyAt[owner] = 0.0;
}

// Map end and plugin end.
void ClearRenownCallouts()
{
    for (int owner = 1; owner <= MaxClients; owner++)
    {
        if (g_CalloutUntil[owner] > GetGameTime() && IsClientInGame(owner) && !IsFakeClient(owner))
        {
            HideRenownWorldAnnotation(owner, GetRenownCalloutAnnotationId(owner, owner));
        }
        ResetRenownCalloutsClient(owner);
    }
    g_CalloutCount = 0;
    g_CalloutLogged = false;
}

// ---- Menu --------------------------------------------------------------------

// An item carries its place, so a choice means what the merc read, whatever
// was found for someone else since.
void PackRenownCallout(const char[] name, const float spot[3], char[] info, int maxlen)
{
    FormatEx(info, maxlen, "%d|%d|%d|%s", RoundToNearest(spot[0]), RoundToNearest(spot[1]), RoundToNearest(spot[2]), name);
}

bool UnpackRenownCallout(const char[] info, char[] name, int maxlen, float spot[3])
{
    char parts[4][RENOWN_CALLOUTS_NAME];
    if (ExplodeString(info, "|", parts, sizeof(parts), sizeof(parts[]), true) != 4 || parts[3][0] == '\0')
    {
        return false;
    }
    for (int axis = 0; axis < 3; axis++)
    {
        spot[axis] = StringToFloat(parts[axis]);
    }
    strcopy(name, maxlen, parts[3]);
    return true;
}

// The places of the last read, with how far each is from a point.
Menu BuildRenownCalloutMenu(const float from[3], bool markers)
{
    Menu menu = new Menu(RenownCalloutMenuHandler);
    menu.SetTitle("Callout\nYour squad sees a marker there for %d s\n \n", RoundToFloor(RENOWN_CALLOUTS_SECONDS));
    char info[96], line[64];
    for (int i = 0; i < g_CalloutCount; i++)
    {
        PackRenownCallout(g_CalloutNames[i], g_CalloutSpots[i], info, sizeof(info));
        FormatEx(line, sizeof(line), "%s · %d m", g_CalloutNames[i], GetRenownArrowMeters(GetVectorDistance(from, g_CalloutSpots[i])));
        menu.AddItem(info, line);
    }
    // !callouts was this switch before it was this menu.
    menu.AddItem("markers", markers ? "Robot markers: on  !markers" : "Robot markers: off  !markers");
    return menu;
}

void ShowRenownCalloutMenu(int client)
{
    ReadRenownCalloutsNow();
    float from[3];
    GetClientAbsOrigin(client, from);
    if (g_CalloutCount == 0)
    {
        RenownChat(client, "No places are known on this map");
    }
    BuildRenownCalloutMenu(from, IsRenownLastRobotsOn(client)).Display(client, MENU_TIME_FOREVER);
}

public int RenownCalloutMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[96], name[RENOWN_CALLOUTS_NAME];
    float spot[3];
    menu.GetItem(item, info, sizeof(info));
    if (StrEqual(info, "markers"))
    {
        ToggleRenownLastRobots(client, false);
        ShowRenownCalloutMenu(client);
    }
    else if (UnpackRenownCallout(info, name, sizeof(name), spot))
    {
        CallOutRenownPlace(client, name, spot);
    }
    return 0;
}

// ---- The callout itself --------------------------------------------------------

bool CallOutRenownPlace(int client, const char[] name, const float spot[3])
{
    if (GetClientTeam(client) != RenownMercTeam())
    {
        RenownChat(client, "Callouts are for mercs in the squad");
        return false;
    }
    float now = GetGameTime();
    float wait = GetRenownLastRobotsOnceWait(g_CalloutReadyAt[client], now);
    if (wait > 0.0)
    {
        RenownChat(client, "{cmd}!callout{reset} works again in {value}%d{reset} s", RoundToCeil(wait));
        return false;
    }
    char text[RENOWN_CALLOUTS_NAME + MAX_NAME_LENGTH + 4];
    FormatEx(text, sizeof(text), "%N: %s", client, name);
    float raised[3];
    raised = spot;
    raised[2] += RENOWN_CALLOUTS_RAISE;
    int seen = ShowRenownCallout(client, raised, text, now);
    RenownChatTeam(RenownMercTeam(), "{value}%N{reset} marked {value}%s{reset}", client, name);
    LogMessage("Renown callouts: %N marked %s at %.0f %.0f %.0f for %d mercs on %s", client, name, spot[0], spot[1], spot[2], seen, g_CurrentMap);
    return true;
}

public Action CommandRenownCallout(int client, int args)
{
    if (client < 1 || !IsClientInGame(client) || IsFakeClient(client))
    {
        RenownReply(client, "Callouts only work in game");
        return Plugin_Handled;
    }
    if (GetClientTeam(client) != RenownMercTeam())
    {
        RenownReply(client, "Callouts are for mercs in the squad");
        return Plugin_Handled;
    }
    ShowRenownCalloutMenu(client);
    return Plugin_Handled;
}
