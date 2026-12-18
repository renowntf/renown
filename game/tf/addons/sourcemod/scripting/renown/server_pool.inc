#if defined _RENOWN_SERVER_POOL_INCLUDED
    #endinput
#endif
#define _RENOWN_SERVER_POOL_INCLUDED

// One pool: every Renown server can run every server type, a playlist or
// Attack on Teufort (renown_playlist "aot"), and the API says which while
// the server is empty (docs/internal/lobby-and-queue.md, "One pool"). The
// API answers switchPlaylist: a playlist id, or "aot".
//   - A playlist server asks on its playlist route (playlist_rotation.inc).
//   - An AOT server asks GET /api/renown/playlists/aot/server on the same
//     15 second tick while nobody is on it, with its server id and sync token.
//   - Into AOT: renown_playlist "aot" until restart (like sm_renown_mode aot),
//     then the next map of renown_aot_maps. On AOT an MvM map moves on to an
//     AOT map, the next map is the next AOT map, and the change-level votes
//     are on. Out of AOT they go back to what they were.
// A switch happens only with no human on the server.
//
// Off switch: renown_pool, 0 by default. While it is 0 the server is
// exactly as before the pool: the heartbeat sends no serverType, slots or
// aotReady (so the API never moves it unasked and never hands it AOT),
// renown_playlist "aot" and switchPlaylist "aot" are ignored, and an admin
// cannot switch it to aot. A queue takeover between playlists works as it
// always did. renown_pool 1 turns the pool on for this server.
// Included from playlist.inc.

#define RENOWN_AOT_MAP_LIST_LENGTH 256
#define RENOWN_AOT_MAX_MAPS 16

ConVar g_CvarAotMaps;
ConVar g_CvarPool;
// The change-level votes AOT turns on, and their values before; -1 when
// Renown did not change them.
char g_RenownAotVoteCvars[][] = { "sv_vote_issue_changelevel_allowed", "sv_vote_issue_nextlevel_allowed" };
int g_RenownAotVoteSaved[2] = { -1, -1 };

void CreateRenownServerPoolConVars()
{
    g_CvarAotMaps = CreateConVar("renown_aot_maps", "ctf_2fort,cp_badlands,cp_foundry,koth_viaduct,pl_upward", "Maps a server plays as Attack on Teufort (renown_playlist aot), in order, comma separated", FCVAR_NOTIFY);
    g_CvarPool = CreateConVar("renown_pool", "0", "1: this server is in the pool, so the API may move it between server types while it is empty, Attack on Teufort included. 0: as before the pool", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarPool.AddChangeHook(OnRenownPoolChanged);
}

// Whether the pool is on for this server (renown_pool 1).
bool IsRenownPoolOn()
{
    return g_CvarPool != null && g_CvarPool.BoolValue;
}

public void OnRenownPoolChanged(ConVar cvar, const char[] oldValue, const char[] newValue)
{
    if (!IsRenownPoolOn() && IsRenownAotPlaylistSet() && g_PlaylistAdminOverrideSet)
    {
        // Turned off while the queue or an admin had it on AOT: the config's
        // playlist from the next map on, as after sm_renown_mode default.
        DropRenownPlaylistOverride();
        LogMessage("Renown: renown_pool is 0, so this server leaves Attack on Teufort at the next map");
    }
    ApplyRenownAotVotes(IsRenownAotServerType());
    ApplyRenownServerBrowser();
}

// Whether this server runs Attack on Teufort in the pool: the pool is on and
// renown_playlist is "aot".
bool IsRenownAotServerType()
{
    return IsRenownPoolOn() && IsRenownAotPlaylistSet();
}

// Whether renown_playlist says "aot". An admin's or the queue's switch
// counts before the config files put theirs back.
bool IsRenownAotPlaylistSet()
{
    char id[32];
    if (g_PlaylistAdminOverrideSet)
    {
        strcopy(id, sizeof(id), g_PlaylistAdminOverride);
    }
    else if (g_CvarPlaylist != null)
    {
        g_CvarPlaylist.GetString(id, sizeof(id));
    }
    TrimString(id);
    return StrEqual(id, RENOWN_AOT_TYPE, false);
}

// The AOT map after current in list (comma separated), from the start when
// current is not in it. installed: skip maps this server does not have.
bool NextRenownAotMap(const char[] list, const char[] current, bool installed, char[] map, int maxlen)
{
    char maps[RENOWN_AOT_MAX_MAPS][PLATFORM_MAX_PATH];
    int count = list[0] == '\0' ? 0 : ExplodeString(list, ",", maps, sizeof(maps), sizeof(maps[]));
    int at = -1;
    for (int index = 0; index < count; index++)
    {
        TrimString(maps[index]);
        if (at == -1 && StrEqual(maps[index], current, false))
        {
            at = index;
        }
    }
    char found[PLATFORM_MAX_PATH];
    for (int step = 1; step <= count; step++)
    {
        int index = (at + step) % count;
        if (maps[index][0] == '\0' || !IsRenownSafeMapName(maps[index]))
        {
            continue;
        }
        if (installed && FindMap(maps[index], found, sizeof(found)) == FindMap_NotFound)
        {
            continue;
        }
        strcopy(map, maxlen, maps[index]);
        return true;
    }
    map[0] = '\0';
    return false;
}

bool PickRenownAotMap(char[] map, int maxlen)
{
    char list[RENOWN_AOT_MAP_LIST_LENGTH];
    g_CvarAotMaps.GetString(list, sizeof(list));
    return NextRenownAotMap(list, g_CurrentMap, true, map, maxlen);
}

void ScheduleRenownAotMap(const char[] map)
{
    DataPack pack = new DataPack();
    pack.WriteCell(g_PlaylistSerial);
    pack.WriteString(map);
    CreateTimer(RENOWN_PLAYLIST_ADMIN_DELAY, Timer_RenownAotChangeLevel, pack, TIMER_FLAG_NO_MAPCHANGE | TIMER_DATA_HNDL_CLOSE);
}

public Action Timer_RenownAotChangeLevel(Handle timer, DataPack pack)
{
    pack.Reset();
    int serial = pack.ReadCell();
    char map[PLATFORM_MAX_PATH];
    pack.ReadString(map, sizeof(map));
    // A later switch (or a new map) drops this one.
    if (serial == g_PlaylistSerial && IsRenownAotServerType())
    {
        ForceChangeLevel(map, "Renown: Attack on Teufort");
    }
    return Plugin_Stop;
}

// Whether this server can run Attack on Teufort: aot.smx is loaded and a map
// of renown_aot_maps is installed. The heartbeat says so (aotReady), and the
// pool never moves a server to AOT without it.
bool IsRenownAotReady()
{
    char version[16], map[PLATFORM_MAX_PATH];
    return GetRenownAotVersion(version, sizeof(version)) && PickRenownAotMap(map, sizeof(map));
}

// Into Attack on Teufort, onto the next AOT map. False when it already runs
// AOT or no AOT map is installed.
bool SwitchRenownServerToAot(const char[] by)
{
    if (!IsRenownPoolOn() || IsRenownAotServerType())
    {
        return false;
    }
    char map[PLATFORM_MAX_PATH];
    if (!PickRenownAotMap(map, sizeof(map)))
    {
        LogError("Renown: no map of renown_aot_maps is installed, so this server stays on %s instead of Attack on Teufort", g_CurrentMap);
        return false;
    }
    SetRenownPlaylistOverride(RENOWN_AOT_TYPE);
    LogMessage("Renown %s moved this empty server to Attack on Teufort on %s", by, map);
    RenownChatAll("Playlist now {value}Attack on Teufort{reset}, new map in %d s", RoundToNearest(RENOWN_PLAYLIST_ADMIN_DELAY));
    ScheduleRenownAotMap(map);
    return true;
}

// The API's switchPlaylist: a playlist, or Attack on Teufort.
bool SwitchRenownServerType(const char[] id)
{
    if (StrEqual(id, RENOWN_AOT_TYPE, false))
    {
        if (!SwitchRenownServerToAot("the queue"))
        {
            return false;
        }
        // The queue took over: an admin's hold is gone (#151).
        SetRenownModeAdminHeld(false);
        return true;
    }
    return SwitchRenownPlaylistForQueue(id);
}

void CommandRenownPlaylistAot(int client)
{
    if (!IsRenownPoolOn())
    {
        RenownReply(client, "{error}The pool is off on this server{reset} (renown_pool 0)");
        return;
    }
    if (IsRenownAotServerType())
    {
        RenownReply(client, "This server already runs {value}Attack on Teufort{reset}");
        return;
    }
    if (!SwitchRenownServerToAot("an admin"))
    {
        RenownReply(client, "{error}No Attack on Teufort map is installed{reset} (renown_aot_maps)");
        return;
    }
    // Held for the admin: the pool no longer moves it back (#151).
    SetRenownModeAdminHeld(true);
    LogAction(client, -1, "\"%L\" set the Renown playlist to aot", client);
    RenownReply(client, "Mode set to {value}Attack on Teufort{reset}, changing map");
}

// After the configs: AOT's maps and votes, or the votes put back.
void RenownServerPoolConfigsExecuted()
{
    bool aot = IsRenownAotServerType();
    ApplyRenownAotVotes(aot);
    if (!aot)
    {
        return;
    }
    char map[PLATFORM_MAX_PATH];
    if (!PickRenownAotMap(map, sizeof(map)))
    {
        return;
    }
    if (IsMvMMap())
    {
        // AOT runs on normal maps: on to one.
        LogMessage("Renown: Attack on Teufort does not run on %s, changing to %s", g_CurrentMap, map);
        ScheduleRenownAotMap(map);
        return;
    }
    SetNextMap(map);
}

void ApplyRenownAotVotes(bool aot)
{
    for (int index = 0; index < sizeof(g_RenownAotVoteCvars); index++)
    {
        ConVar cvar = FindConVar(g_RenownAotVoteCvars[index]);
        if (cvar == null)
        {
            continue;
        }
        if (aot)
        {
            if (g_RenownAotVoteSaved[index] == -1)
            {
                g_RenownAotVoteSaved[index] = cvar.IntValue;
            }
            cvar.IntValue = 1;
        }
        else if (g_RenownAotVoteSaved[index] != -1)
        {
            cvar.IntValue = g_RenownAotVoteSaved[index];
            g_RenownAotVoteSaved[index] = -1;
        }
    }
}

// Every playlist tick on AOT: an empty server asks whether to switch.
void TickRenownAotPool()
{
    if (CountRenownPlaylistHumans() == 0 && CanRenownPlaylistTakeOrders())
    {
        RequestRenownAotPoolState();
    }
}

void RequestRenownAotPoolState()
{
#if defined _ripext_included_
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        return;
    }
    char base[256], syncUrl[384], token[256], serverId[64];
    if (!GetRenownApiBase(base, sizeof(base)) || !GetRenownPlaylistIdentity(base, syncUrl, sizeof(syncUrl), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return;
    }
    char url[384], map[PLATFORM_MAX_PATH];
    FormatEx(url, sizeof(url), "%s/api/renown/playlists/%s/server", base, RENOWN_AOT_TYPE);
    GetRenownPlaylistQueryMap(map, sizeof(map));
    HTTPRequest request = NewRenownJsonRequest(url, token);
    request.AppendQueryParam("map", "%s", map);
    request.AppendQueryParam("serverId", "%s", serverId);
    if (IsRenownModeAdminHeld())
    {
        // An admin put it on AOT: the walk-in rule leaves it there (#151).
        request.AppendQueryParam("held", "admin");
    }
    request.Get(OnRenownAotPoolResponse, g_PlaylistSerial);
#endif
}

#if defined _ripext_included_
public void OnRenownAotPoolResponse(HTTPResponse response, any serial, const char[] error)
{
    char contentType[96];
    if (serial != g_PlaylistSerial || !IsRenownAotServerType() || response.Status != HTTPStatus_OK || !IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    char id[32];
    if (root == null || !ReadRenownJsonString(root, "switchPlaylist", id, sizeof(id)))
    {
        return;
    }
    LowercaseRenownString(id);
    if (FindRenownPlaylist(id) != -1 && CountRenownPlaylistHumans() == 0)
    {
        SwitchRenownPlaylistForQueue(id);
    }
}
#endif

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_ServerPool()
{
    char map[PLATFORM_MAX_PATH];
    char list[] = "ctf_2fort, cp_badlands,cp_foundry";
    AssertTrue("renown_pool exists", g_CvarPool != null);
    AssertTrue("an AOT map after an MvM map", NextRenownAotMap(list, "mvm_decoy", false, map, sizeof(map)));
    AssertTrue("from an MvM map: the first AOT map", StrEqual(map, "ctf_2fort"));
    NextRenownAotMap(list, "ctf_2fort", false, map, sizeof(map));
    AssertTrue("the next AOT map, spaces trimmed", StrEqual(map, "cp_badlands"));
    NextRenownAotMap(list, "CP_FOUNDRY", false, map, sizeof(map));
    AssertTrue("after the last map: the first again", StrEqual(map, "ctf_2fort"));
    NextRenownAotMap("ctf_2fort", "ctf_2fort", false, map, sizeof(map));
    AssertTrue("one map: that map again", StrEqual(map, "ctf_2fort"));
    AssertFalse("no map in an empty list", NextRenownAotMap("", "ctf_2fort", false, map, sizeof(map)));
    NextRenownAotMap("../cfg/x,pl_upward", "mvm_decoy", false, map, sizeof(map));
    AssertTrue("an unsafe map name is skipped", StrEqual(map, "pl_upward"));
    AssertTrue("aot is a switch the plugin takes", StrEqual(RENOWN_AOT_TYPE, "aot"));
    AssertEq("aot is no playlist", FindRenownPlaylist(RENOWN_AOT_TYPE), -1);

    // sm_renown_mode takes the mode names admins type (playlist_notices.inc).
    char typed[32] = " Mission ";
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode mission is Missions", StrEqual(typed, "missions") && FindRenownPlaylist(typed) != -1);
    strcopy(typed, sizeof(typed), "EXPEDITION");
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode expedition is Expeditions", StrEqual(typed, "expeditions") && FindRenownPlaylist(typed) != -1);
    strcopy(typed, sizeof(typed), "none");
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode none is off", StrEqual(typed, "off"));
    strcopy(typed, sizeof(typed), "Raid");
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode raid is the Raid playlist", StrEqual(typed, "raid") && FindRenownPlaylist(typed) != -1);
    AssertTrue("one admin command under both names", CommandExists("sm_renown_mode") && CommandExists("sm_renown_playlist"));

    // A switch by the queue or an admin sets the override (and renown_playlist,
    // left alone here so the test server keeps its own).
    bool poolBefore = IsRenownPoolOn();
    bool overrideSet = g_PlaylistAdminOverrideSet;
    char overrideId[sizeof(g_PlaylistAdminOverride)];
    strcopy(overrideId, sizeof(overrideId), g_PlaylistAdminOverride);

    // The pool off (the default): everything as before the pool.
    g_CvarPool.SetBool(false);
    AssertFalse("renown_pool is 0: the pool is off", IsRenownPoolOn());
    g_PlaylistAdminOverrideSet = true;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
    AssertFalse("pool off: renown_playlist aot does not make it AOT", IsRenownAotServerType());
    char cfgMode[24], offMode[24];
    GetConVarString(g_CvarMode, cfgMode, sizeof(cfgMode));
    GetRenownConfiguredMode(offMode, sizeof(offMode));
    AssertStrEq("pool off: renown_mode is the profile's", offMode, cfgMode);
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), "missions");
    AssertFalse("pool off: the queue's aot is ignored", SwitchRenownServerType(RENOWN_AOT_TYPE));
    AssertStrEq("pool off: the playlist stays", g_PlaylistAdminOverride, "missions");
    if (g_Mode != Mode_Aot && !g_RenownAotRuntime)
    {
        char offTag[32], offLabel[48];
        strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
        GetRenownBrowserMode(offTag, sizeof(offTag), offLabel, sizeof(offLabel));
        AssertFalse("pool off: the browser never says aot on an MvM map", StrEqual(offTag, "aot"));
    }

    // The pool on.
    g_PlaylistAdminOverrideSet = false;
    g_CvarPool.SetBool(true);
    AssertTrue("renown_pool is 1: the pool is on", IsRenownPoolOn());
    g_PlaylistAdminOverrideSet = true;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
    AssertTrue("switched to aot: the server runs AOT", IsRenownAotServerType());
    char mode[24];
    GetRenownConfiguredMode(mode, sizeof(mode));
    AssertTrue("on aot the profile's renown_mode gives way", StrEqual(mode, "rift"));
    // The browser (server_browser.inc) shows AOT before the map changes.
    char tag[32], label[48];
    GetRenownBrowserMode(tag, sizeof(tag), label, sizeof(label));
    AssertStrEq("on aot the browser tag is aot", tag, "aot");
    AssertStrEq("on aot the game name is Attack on Teufort", label, "Attack on Teufort");
    char wanted[RENOWN_BROWSER_TAGS_MAX];
    BuildRenownBrowserTags("renown,renown.tf,mvm,coop,pve,missions,tf2", tag, false, wanted, sizeof(wanted));
    AssertStrEq("on aot the tags say aot, not missions", wanted, "renown,renown.tf,mvm,coop,pve,aot,tf2");
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), "expeditions");
    AssertFalse("switched to a playlist: no longer AOT", IsRenownAotServerType());
    if (g_Mode != Mode_Aot && !g_RenownAotRuntime)
    {
        // On an MvM map the browser no longer says aot.
        GetRenownBrowserMode(tag, sizeof(tag), label, sizeof(label));
        AssertFalse("off aot the browser tag is no longer aot", StrEqual(tag, "aot"));
    }
    // Turned off while on AOT: back to the config's playlist.
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
    g_CvarPool.SetBool(false);
    AssertFalse("turned off on aot: the override is dropped", g_PlaylistAdminOverrideSet);
    AssertFalse("turned off on aot: no longer AOT", IsRenownAotServerType());
    // A switch outlives a reload of the plugin (#146): it is kept in
    // renown_playlist_held, which the next build reads back.
    char heldBefore[32];
    g_CvarPlaylistHeld.GetString(heldBefore, sizeof(heldBefore));
    HoldRenownPlaylistOverride("invasion");
    char held[32];
    g_CvarPlaylistHeld.GetString(held, sizeof(held));
    AssertStrEq("a switch is held in renown_playlist_held", held, "invasion");
    g_PlaylistAdminOverrideSet = false;
    g_PlaylistAdminOverride[0] = '\0';
    RestoreRenownHeldPlaylist();
    AssertTrue("after a reload the switch is back", g_PlaylistAdminOverrideSet && StrEqual(g_PlaylistAdminOverride, "invasion"));
    // An admin's hold (#151) is told apart from the queue's, and goes with it.
    bool adminBefore = g_CvarPlaylistAdminHeld.BoolValue;
    SetRenownModeAdminHeld(true);
    AssertTrue("an admin's switch is held for the admin", IsRenownModeAdminHeld());
    DropRenownPlaylistOverride();
    g_CvarPlaylistHeld.GetString(held, sizeof(held));
    AssertTrue("sm_renown_mode default lets go of it", !g_PlaylistAdminOverrideSet && held[0] == '\0');
    AssertFalse("sm_renown_mode default ends the admin's hold", g_CvarPlaylistAdminHeld.BoolValue || IsRenownModeAdminHeld());
    HoldRenownPlaylistOverride("invasion");
    AssertFalse("the queue's switch is not an admin's hold", IsRenownModeAdminHeld());
    DropRenownPlaylistOverride();
    g_CvarPlaylistHeld.SetString(heldBefore);
    g_CvarPlaylistAdminHeld.SetBool(adminBefore);

    g_PlaylistAdminOverrideSet = overrideSet;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), overrideId);
    g_CvarPool.SetBool(poolBefore);

    // The change-level votes: on for AOT, back to what they were after.
    ConVar vote = FindConVar(g_RenownAotVoteCvars[0]);
    if (vote != null && g_RenownAotVoteSaved[0] == -1)
    {
        int before = vote.IntValue;
        vote.IntValue = 0;
        ApplyRenownAotVotes(true);
        AssertEq("on aot the change-level vote is on", vote.IntValue, 1);
        ApplyRenownAotVotes(true);
        ApplyRenownAotVotes(false);
        AssertEq("off aot the vote is as it was, after two switches in", vote.IntValue, 0);
        AssertEq("off aot nothing is left to put back", g_RenownAotVoteSaved[0], -1);
        vote.IntValue = before;
    }
}
#endif
