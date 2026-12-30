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
//     then the next AOT map (renown_aot_maps; empty: the AOT map pool's
//     file, RENOWN_AOT_MAP_FILE). On AOT an MvM map moves on to an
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
// The AOT map pool, one map a line: tools/aot-files.ts writes it into every
// server package from game-data aot-map-pool.ts (#164).
#define RENOWN_AOT_MAP_FILE "configs/aot/renown_maps.txt"
// The maps of a server without that file.
#define RENOWN_AOT_BASE_MAPS "ctf_2fort,cp_badlands,cp_foundry,koth_viaduct,pl_upward"

ConVar g_CvarAotMaps;
// RENOWN_AOT_MAP_FILE's maps, read once a map; null before that.
ArrayList g_RenownAotFileMaps;
ConVar g_CvarPool;
// The change-level votes AOT turns on, and their values before; -1 when
// Renown did not change them.
char g_RenownAotVoteCvars[][] = { "sv_vote_issue_changelevel_allowed", "sv_vote_issue_nextlevel_allowed" };
int g_RenownAotVoteSaved[2] = { -1, -1 };

void CreateRenownServerPoolConVars()
{
    g_CvarAotMaps = CreateConVar("renown_aot_maps", "", "Maps a server plays as Attack on Teufort (renown_playlist aot), in order, comma separated. Empty: every map of the AOT map pool (configs/aot/renown_maps.txt)", FCVAR_NOTIFY);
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
    char names[RENOWN_AOT_MAX_MAPS][PLATFORM_MAX_PATH];
    int count = list[0] == '\0' ? 0 : ExplodeString(list, ",", names, sizeof(names), sizeof(names[]));
    ArrayList maps = new ArrayList(ByteCountToCells(PLATFORM_MAX_PATH));
    for (int index = 0; index < count; index++)
    {
        TrimString(names[index]);
        maps.PushString(names[index]);
    }
    bool found = NextRenownAotMapOf(maps, current, installed, map, maxlen);
    delete maps;
    return found;
}

// The same, of a list of names.
bool NextRenownAotMapOf(ArrayList maps, const char[] current, bool installed, char[] map, int maxlen)
{
    char name[PLATFORM_MAX_PATH], found[PLATFORM_MAX_PATH];
    int count = maps.Length;
    int at = -1;
    for (int index = 0; index < count && at == -1; index++)
    {
        maps.GetString(index, name, sizeof(name));
        if (StrEqual(name, current, false))
        {
            at = index;
        }
    }
    for (int step = 1; step <= count; step++)
    {
        maps.GetString((at + step) % count, name, sizeof(name));
        if (name[0] == '\0' || !IsRenownSafeMapName(name))
        {
            continue;
        }
        if (installed && FindMap(name, found, sizeof(found)) == FindMap_NotFound)
        {
            continue;
        }
        strcopy(map, maxlen, name);
        return true;
    }
    map[0] = '\0';
    return false;
}

// The maps in a file, one a line; none when there is no such file.
ArrayList ReadRenownAotMapFile(const char[] path)
{
    ArrayList maps = new ArrayList(ByteCountToCells(PLATFORM_MAX_PATH));
    File file = OpenFile(path, "r");
    if (file == null)
    {
        return maps;
    }
    char line[PLATFORM_MAX_PATH];
    while (!file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        TrimString(line);
        if (line[0] != '\0' && line[0] != '/')
        {
            maps.PushString(line);
        }
    }
    delete file;
    return maps;
}

bool PickRenownAotMap(char[] map, int maxlen)
{
    char list[RENOWN_AOT_MAP_LIST_LENGTH];
    g_CvarAotMaps.GetString(list, sizeof(list));
    TrimString(list);
    if (list[0] != '\0')
    {
        return NextRenownAotMap(list, g_CurrentMap, true, map, maxlen);
    }
    if (g_RenownAotFileMaps == null)
    {
        char path[PLATFORM_MAX_PATH];
        BuildPath(Path_SM, path, sizeof(path), RENOWN_AOT_MAP_FILE);
        g_RenownAotFileMaps = ReadRenownAotMapFile(path);
    }
    if (g_RenownAotFileMaps.Length == 0)
    {
        return NextRenownAotMap(RENOWN_AOT_BASE_MAPS, g_CurrentMap, true, map, maxlen);
    }
    return NextRenownAotMapOf(g_RenownAotFileMaps, g_CurrentMap, true, map, maxlen);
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

// Whether this server can run Attack on Teufort: aot.smx is loaded and one of
// its AOT maps is installed. The heartbeat says so (aotReady), and the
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
        LogError("Renown: no Attack on Teufort map is installed (renown_aot_maps, %s), so this server stays on %s instead of Attack on Teufort", RENOWN_AOT_MAP_FILE, g_CurrentMap);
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
    // An update may have brought a new list.
    delete g_RenownAotFileMaps;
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

#include "renown/server_pool_tests.inc"
