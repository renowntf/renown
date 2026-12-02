#if defined _RENOWN_PLAYLIST_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_INCLUDED

// Playlists: the four public queues (Missions, Expeditions, Blitz, Elite Ops)
// share one schedule that the Renown API serves. A server with
// renown_playlist set asks the API at every map start what to run on the
// current map (mode, popfile, start wave, modifiers, XP multiplier) and which
// map comes next, and moves on to that map when a run ends.
//
// With renown_playlist empty none of this runs and renown_mode decides the
// mode exactly as before. If the API cannot be reached the current map keeps
// running with plain rules and the next map asks again.

#define RENOWN_PLAYLIST_COUNT 4
#define RENOWN_MODIFIER_COUNT 6
#define RENOWN_MAX_MODIFIER_PARTS 12
#define RENOWN_PLAYLIST_TITLE_LENGTH 96
// Room for a Steam Workshop id, a number of up to 20 digits.
#define RENOWN_WORKSHOP_ID_LENGTH 24
#define RENOWN_PLAYLIST_TICK 15.0
#define RENOWN_PLAYLIST_RETRY_SECONDS 300.0
#define RENOWN_PLAYLIST_EMPTY_COOLDOWN 60.0
#define RENOWN_PLAYLIST_EMPTY_DELAY 2.0
#define RENOWN_PLAYLIST_ADMIN_DELAY 5.0
#define RENOWN_PLAYLIST_FETCH_FALLBACK 8.0
#define RENOWN_PLAYLIST_NOTICE_DELAY 7.0
// Consecutive map changes made because the map was out of its window. If the
// API keeps saying the new map is out of window too, stop instead of looping.
#define RENOWN_PLAYLIST_MAX_BLIND_CHANGES 3
#define RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS 3
#define RENOWN_LOW_GRAVITY_SCALE 0.4
#define RENOWN_GLASS_CANNON_SCALE 1.5
#define RENOWN_ELITE_SURGE_GRADES 2
#define RENOWN_BLOODLUST_HEAL 40
#define RENOWN_HARDCORE_RESPAWN_LOCK 99999.0
#define RENOWN_DEATHFLAG_DEADRINGER 32

char g_RenownPlaylistIds[RENOWN_PLAYLIST_COUNT][] = { "missions", "expeditions", "blitz", "elite" };
char g_RenownPlaylistLabels[RENOWN_PLAYLIST_COUNT][] = { "Missions", "Expeditions", "Blitz", "Elite Ops" };

// Same order as RenownModifier. Labels and descriptions match the website.
char g_RenownModifierIds[RENOWN_MODIFIER_COUNT][] = { "glass_cannon", "elite_surge", "low_gravity", "bloodlust", "hardcore", "double_xp" };
char g_RenownModifierLabels[RENOWN_MODIFIER_COUNT][] = { "Glass Cannon", "Elite Surge", "Low Gravity", "Bloodlust", "Hardcore", "Double XP" };
char g_RenownModifierDescriptions[RENOWN_MODIFIER_COUNT][] =
{
    "Mercs deal 50% more damage and take 50% more damage.",
    "Robot threat tiers roll two grades higher.",
    "Gravity drops to 40%.",
    "No passive regen. Every robot you destroy heals you 40 health.",
    "No grave revives. Downed mercs come back when the wave ends.",
    "Every credit is worth twice the Renown XP.",
};

enum
{
    PlaylistFetch_MapStart,
    PlaylistFetch_Rotation,
    PlaylistFetch_Refresh,
};

enum RenownRotationStage
{
    Rotation_Idle,
    Rotation_Fetching,
    Rotation_Scheduled,
};

enum RenownRotationReason
{
    Rotation_RunEnd,
    Rotation_Empty,
    Rotation_Admin,
    Rotation_AdminOff,
};

// One answer from GET /api/renown/playlists/{id}/server.
enum struct RenownPlaylistSnapshot
{
    int playlist;
    bool inWindow;
    bool expedition;
    char popfile[RENOWN_MAX_RUN_MISSION];
    char title[RENOWN_PLAYLIST_TITLE_LENGTH];
    int startWave;
    int modifierBits;
    float xpMultiplier;
    // Unix time the current window ends, 0 when the API did not say.
    int windowEndsAt;
    char nextMap[PLATFORM_MAX_PATH];
    // Set when the next map is a Steam Workshop map: its Workshop id.
    char nextWorkshopId[RENOWN_WORKSHOP_ID_LENGTH];
    char nextPopfile[RENOWN_MAX_RUN_MISSION];
    char nextTitle[RENOWN_PLAYLIST_TITLE_LENGTH];
    bool nextExpedition;
    int nextStartWave;
}

ConVar g_CvarPlaylist;
ConVar g_CvarPlaylistRotateDelay;
ConVar g_CvarBlitzCashPercent;
ConVar g_CvarGravity;

// This map's answer. Only valid while g_PlaylistActive is true.
RenownPlaylistSnapshot g_Playlist;
bool g_PlaylistActive;
// The answer fetched just before a map change, so the change uses the
// freshest next map.
RenownPlaylistSnapshot g_PlaylistFresh;
bool g_PlaylistFreshValid;
// Bumped on every map start, map end and playlist switch. HTTP answers and
// timers carry the value they were started with and are dropped when it no
// longer matches, so an answer for the previous map never touches this one.
int g_PlaylistSerial;
Handle g_PlaylistTimer;
bool g_PlaylistOutOfWindow;
bool g_PlaylistExpiryChecked;
float g_PlaylistNextRetryAt;
float g_PlaylistNextEmptyRotationAt;
RenownRotationStage g_PlaylistRotationStage = Rotation_Idle;
RenownRotationReason g_PlaylistRotationReason = Rotation_RunEnd;
int g_PlaylistNoticeUserId[MAXPLAYERS + 1];
int g_PlaylistJumpAttempts;
float g_PlaylistNextJumpAt;

// These survive map changes on purpose.
char g_PlaylistPendingMap[PLATFORM_MAX_PATH];
// The name the engine loads for g_PlaylistPendingMap. It differs for a Steam
// Workshop map, which is loaded as "workshop/<id>".
char g_PlaylistPendingLevel[PLATFORM_MAX_PATH];
char g_PlaylistPendingPopfile[RENOWN_MAX_RUN_MISSION];
int g_PlaylistBlindChanges;
bool g_PlaylistBlindWarned;
bool g_PlaylistFailureLogged;
char g_PlaylistBadIdLogged[64];
char g_PlaylistMissingMapLogged[PLATFORM_MAX_PATH];
// sm_renown_playlist outlives the server.cfg that runs on every map change:
// the admin's choice is put back after configs execute until the server
// restarts or "sm_renown_playlist default" hands control back to the config.
bool g_PlaylistAdminOverrideSet;
char g_PlaylistAdminOverride[32];

bool g_LowGravityApplied;
float g_LowGravityOriginal;

bool g_HardcoreRespawnPropChecked;
bool g_HardcoreRespawnPropOk;
bool g_HardcoreLockActive;
float g_HardcoreSavedRespawnTime;

// ---- Setup and map lifecycle ----------------------------------------------

void CreateRenownPlaylistConVars()
{
    g_CvarPlaylist = CreateConVar("renown_playlist", "", "Playlist this server runs: missions, expeditions, blitz or elite. Empty keeps renown_mode and never rotates maps.", FCVAR_NOTIFY);
    g_CvarPlaylistRotateDelay = CreateConVar("renown_playlist_rotate_delay", "25", "Seconds between the end of a playlist run and the change to the next map", _, true, 5.0, true, 120.0);
    g_CvarBlitzCashPercent = CreateConVar("renown_blitz_cash_percent", "1.0", "Share of the skipped waves' credits players start with when a playlist starts at a late wave (1.0 = every credit collected)", _, true, 0.0, true, 2.0);
}

void InitRenownPlaylist()
{
    g_CvarGravity = FindConVar("sv_gravity");
}

void RegisterRenownPlaylistCommands()
{
    RegConsoleCmd("sm_playlist", CommandRenownPlaylistInfo, "Show this server's playlist, modifiers, window and next map");
    RegAdminCmd("sm_renown_playlist", CommandRenownPlaylistSwitch, ADMFLAG_CHANGEMAP, "Switch the server playlist and reload: sm_renown_playlist <missions|expeditions|blitz|elite|off>");
}

void RenownPlaylistMapStart()
{
    g_PlaylistSerial++;
    g_PlaylistActive = false;
    g_PlaylistFreshValid = false;
    g_PlaylistOutOfWindow = false;
    g_PlaylistExpiryChecked = false;
    g_PlaylistRotationStage = Rotation_Idle;
    g_PlaylistJumpAttempts = 0;
    g_PlaylistNextJumpAt = 0.0;
    g_PlaylistNextRetryAt = GetEngineTime() + RENOWN_PLAYLIST_RETRY_SECONDS;
    g_PlaylistNextEmptyRotationAt = 0.0;
    g_RunStartWave = 1;
    for (int client = 0; client <= MaxClients; client++)
    {
        g_PlaylistNoticeUserId[client] = 0;
    }
    g_HardcoreLockActive = false;
    ClearRenownModifiers();
    if (g_PlaylistTimer == null)
    {
        g_PlaylistTimer = CreateTimer(RENOWN_PLAYLIST_TICK, Timer_RenownPlaylistTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void RenownPlaylistMapEnd()
{
    g_PlaylistSerial++;
    // SourceMod closes TIMER_FLAG_NO_MAPCHANGE timers on map change.
    g_PlaylistTimer = null;
    g_PlaylistActive = false;
    g_PlaylistRotationStage = Rotation_Idle;
    // The gamerules entity goes away with the map, so there is nothing to
    // restore for the hardcore respawn lock.
    g_HardcoreLockActive = false;
    ClearRenownModifiers();
}

void RenownPlaylistPluginEnd()
{
    ReleaseRenownHardcoreLock(false);
    RestoreRenownLowGravity();
}

void RenownPlaylistConfigsExecuted()
{
    if (g_PlaylistPendingMap[0] != '\0' && !StrEqual(g_PlaylistPendingMap, g_CurrentMap, false))
    {
        g_PlaylistPendingMap[0] = '\0';
        g_PlaylistPendingPopfile[0] = '\0';
    }
    if (g_PlaylistAdminOverrideSet)
    {
        SetConVarString(g_CvarPlaylist, g_PlaylistAdminOverride);
    }
    if (GetConfiguredRenownPlaylist() < 0)
    {
        return;
    }
    RequestRenownPlaylistState(PlaylistFetch_MapStart);
}

// ---- Lookups ---------------------------------------------------------------

int FindRenownPlaylist(const char[] id)
{
    for (int index = 0; index < RENOWN_PLAYLIST_COUNT; index++)
    {
        if (StrEqual(id, g_RenownPlaylistIds[index], false))
        {
            return index;
        }
    }
    return -1;
}

int FindRenownModifier(const char[] id)
{
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if (StrEqual(id, g_RenownModifierIds[index], false))
        {
            return index;
        }
    }
    return -1;
}

// The playlist renown_playlist names, or -1 when it is empty or unknown. An
// unknown value is logged once per value.
int GetConfiguredRenownPlaylist()
{
    if (g_CvarPlaylist == null)
    {
        return -1;
    }
    char id[64];
    GetConVarString(g_CvarPlaylist, id, sizeof(id));
    TrimString(id);
    if (id[0] == '\0')
    {
        return -1;
    }
    int playlist = FindRenownPlaylist(id);
    if (playlist == -1 && !StrEqual(id, g_PlaylistBadIdLogged))
    {
        strcopy(g_PlaylistBadIdLogged, sizeof(g_PlaylistBadIdLogged), id);
        LogError("renown_playlist \"%s\" is not a playlist. Use missions, expeditions, blitz or elite, or leave it empty. Running plain renown_mode rules.", id);
    }
    return playlist;
}

// For code included before this file, which cannot see the id table.
bool GetConfiguredRenownPlaylistId(char[] buffer, int maxlen)
{
    int playlist = GetConfiguredRenownPlaylist();
    if (playlist < 0)
    {
        buffer[0] = '\0';
        return false;
    }
    strcopy(buffer, maxlen, g_RenownPlaylistIds[playlist]);
    return true;
}

void LowercaseRenownString(char[] value)
{
    for (int index = 0; value[index] != '\0'; index++)
    {
        value[index] = CharToLower(value[index]);
    }
}

// Popfile names go straight into a server command, so only plain file-name
// characters are accepted.
bool IsRenownSafePopfileName(const char[] value)
{
    if (value[0] == '\0' || StrContains(value, "..") != -1)
    {
        return false;
    }
    for (int index = 0; value[index] != '\0'; index++)
    {
        char current = value[index];
        if (!IsCharAlpha(current) && !IsCharNumeric(current) && current != '_' && current != '-' && current != '+' && current != '.')
        {
            return false;
        }
    }
    return true;
}

// A Steam Workshop id: digits only, so it is safe in a console command.
bool IsRenownWorkshopId(const char[] value)
{
    int length = strlen(value);
    if (length < 6 || length >= RENOWN_WORKSHOP_ID_LENGTH)
    {
        return false;
    }
    for (int index = 0; index < length; index++)
    {
        if (!IsCharNumeric(value[index]))
        {
            return false;
        }
    }
    return true;
}

// The Workshop id the playlist gave for a map, or an empty string for a map
// from the maps folder.
void GetRenownPlaylistWorkshopId(const char[] map, char[] workshopId, int maxlen)
{
    workshopId[0] = '\0';
    if (g_PlaylistFreshValid && StrEqual(map, g_PlaylistFresh.nextMap, false))
    {
        strcopy(workshopId, maxlen, g_PlaylistFresh.nextWorkshopId);
    }
    else if (g_PlaylistActive && StrEqual(map, g_Playlist.nextMap, false))
    {
        strcopy(workshopId, maxlen, g_Playlist.nextWorkshopId);
    }
}

// Writes the name the engine loads for a Renown map and says whether the
// server can load it. A Workshop map is loaded as "workshop/<id>"; Steam
// downloads it first when this server does not have it yet.
bool GetRenownLevelName(const char[] map, const char[] workshopId, char[] level, int maxlen)
{
    if (StrEqual(map, g_CurrentMap, false))
    {
        // A reload: the running map under the name the engine knows it by.
        GetCurrentMap(level, maxlen);
        return true;
    }
    if (workshopId[0] == '\0')
    {
        strcopy(level, maxlen, map);
        return IsMapValid(map);
    }
    char wanted[PLATFORM_MAX_PATH];
    FormatEx(wanted, sizeof(wanted), "workshop/%s", workshopId);
    FindMapResult found = FindMap(wanted, level, maxlen);
    if (found == FindMap_NotFound)
    {
        return false;
    }
    if (found == FindMap_PossiblyAvailable)
    {
        strcopy(level, maxlen, wanted);
    }
    return true;
}

// Tells the engine what comes after this map. For a Workshop map it also has
// Steam download the map now, so that the change itself does not wait for it.
void PrepareRenownPlaylistNextMap(RenownPlaylistSnapshot snapshot)
{
    if (snapshot.nextMap[0] == '\0')
    {
        return;
    }
    if (snapshot.nextWorkshopId[0] != '\0')
    {
        char wanted[PLATFORM_MAX_PATH], level[PLATFORM_MAX_PATH];
        ServerCommand("tf_workshop_map_sync %s", snapshot.nextWorkshopId);
        FormatEx(wanted, sizeof(wanted), "workshop/%s", snapshot.nextWorkshopId);
        FindMapResult found = FindMap(wanted, level, sizeof(level));
        if (found != FindMap_NotFound && found != FindMap_PossiblyAvailable)
        {
            SetNextMap(level);
        }
        return;
    }
    if (IsMapValid(snapshot.nextMap))
    {
        SetNextMap(snapshot.nextMap);
    }
}

bool IsRenownSafeMapName(const char[] value)
{
    if (value[0] == '\0' || StrContains(value, "..") != -1)
    {
        return false;
    }
    for (int index = 0; value[index] != '\0'; index++)
    {
        char current = value[index];
        if (!IsCharAlpha(current) && !IsCharNumeric(current) && current != '_' && current != '-' && current != '.' && current != '/')
        {
            return false;
        }
    }
    return true;
}

int CountRenownPlaylistHumans()
{
    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        // Connecting players count too: right after a map change everyone is
        // still loading in.
        if (IsClientConnected(client) && !IsFakeClient(client) && !IsClientSourceTV(client) && !IsClientReplay(client))
        {
            humans++;
        }
    }
    return humans;
}

bool IsRenownMvmWaveRunning()
{
    return IsRenownMvmRuntime() && GameRules_GetRoundState() == RoundState_RoundRunning;
}

void FormatRenownMultiplier(float value, char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "%.2f", value);
    int length = strlen(buffer);
    while (length > 0 && buffer[length - 1] == '0')
    {
        buffer[--length] = '\0';
    }
    if (length > 0 && buffer[length - 1] == '.')
    {
        buffer[--length] = '\0';
    }
}

void FormatRenownDuration(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 0)
    {
        seconds = 0;
    }
    if (seconds < 60)
    {
        FormatEx(buffer, maxlen, "%ds", seconds);
    }
    else if (seconds < 3600)
    {
        FormatEx(buffer, maxlen, "%dm", seconds / 60);
    }
    else if (seconds < 86400)
    {
        FormatEx(buffer, maxlen, "%dh %02dm", seconds / 3600, (seconds / 60) % 60);
    }
    else
    {
        FormatEx(buffer, maxlen, "%dd %dh", seconds / 86400, (seconds / 3600) % 24);
    }
}

void FormatRenownModifierList(int bits, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if ((bits & (1 << index)) == 0)
        {
            continue;
        }
        if (buffer[0] != '\0')
        {
            StrCat(buffer, maxlen, ", ");
        }
        StrCat(buffer, maxlen, g_RenownModifierLabels[index]);
    }
    if (buffer[0] == '\0')
    {
        strcopy(buffer, maxlen, "no modifiers");
    }
}

void LogRenownPlaylistFailure(const char[] format, any ...)
{
    if (g_PlaylistFailureLogged)
    {
        return;
    }
    g_PlaylistFailureLogged = true;
    char reason[256], id[64];
    VFormat(reason, sizeof(reason), format, 2);
    GetConVarString(g_CvarPlaylist, id, sizeof(id));
    LogError("Renown playlist \"%s\" is unavailable: %s. Keeping %s with its current rules and asking again on the next map. Further failures are not logged until it works again.", id, reason, g_CurrentMap);
}

// ---- Talking to the API ------------------------------------------------------

void GetRenownPlaylistQueryMap(char[] map, int maxlen)
{
    char raw[PLATFORM_MAX_PATH];
    GetCurrentMap(raw, sizeof(raw));
    if (!GetMapDisplayName(raw, map, maxlen))
    {
        strcopy(map, maxlen, raw);
    }
    LowercaseRenownString(map);
    for (int index = 0; map[index] != '\0'; index++)
    {
        char current = map[index];
        if (!IsCharAlpha(current) && !IsCharNumeric(current) && current != '_')
        {
            map[0] = '\0';
            return;
        }
    }
}

void GetRenownPlaylistQueryPopfile(char[] popfile, int maxlen)
{
    popfile[0] = '\0';
    // After a playlist change the popfile to run is known before the map
    // loads it, and one map can host several missions in the same window.
    if (g_PlaylistPendingPopfile[0] != '\0' && StrEqual(g_PlaylistPendingMap, g_CurrentMap, false))
    {
        strcopy(popfile, maxlen, g_PlaylistPendingPopfile);
    }
    else if (!ReadRenownMvmPopfile(popfile, maxlen) && g_RenownAotRuntime)
    {
        strcopy(popfile, maxlen, g_RenownAotPopfile);
    }
    LowercaseRenownString(popfile);
    if (popfile[0] != '\0' && !IsRenownSafePopfileName(popfile))
    {
        popfile[0] = '\0';
    }
}

bool RequestRenownPlaylistState(int purpose)
{
    int playlist = GetConfiguredRenownPlaylist();
    if (playlist < 0)
    {
        return false;
    }
#if defined _ripext_included_
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        LogRenownPlaylistFailure("the REST in Pawn extension (rip.ext) is not loaded");
        return false;
    }
    char base[256];
    GetConVarString(g_CvarApiUrl, base, sizeof(base));
    TrimString(base);
    int length = strlen(base);
    while (length > 0 && base[length - 1] == '/')
    {
        base[--length] = '\0';
    }
    if (length == 0)
    {
        LogRenownPlaylistFailure("renown_api_url is empty");
        return false;
    }
    char url[384], map[PLATFORM_MAX_PATH], popfile[RENOWN_MAX_RUN_MISSION];
    FormatEx(url, sizeof(url), "%s/api/renown/playlists/%s/server", base, g_RenownPlaylistIds[playlist]);
    GetRenownPlaylistQueryMap(map, sizeof(map));
    GetRenownPlaylistQueryPopfile(popfile, sizeof(popfile));
    HTTPRequest request = new HTTPRequest(url);
    request.AppendQueryParam("map", "%s", map);
    request.AppendQueryParam("popfile", "%s", popfile);
    request.SetHeader("Accept", "application/json");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    int value = ((g_PlaylistSerial & 0xFFFFF) << 8) | (playlist << 4) | purpose;
    request.Get(OnRenownPlaylistResponse, value);
    return true;
#else
    LogRenownPlaylistFailure("this build of the plugin has no REST in Pawn support");
    return false;
#endif
}

#if defined _ripext_included_
public void OnRenownPlaylistResponse(HTTPResponse response, any value, const char[] error)
{
    if ((value >> 8) != (g_PlaylistSerial & 0xFFFFF))
    {
        // Sent for an earlier map or playlist.
        return;
    }
    int playlist = (value >> 4) & 0xF;
    int purpose = value & 0xF;
    RenownPlaylistSnapshot snapshot;
    bool ok = ReadRenownPlaylistResponse(response, error, playlist, snapshot);
    if (ok && g_PlaylistFailureLogged)
    {
        g_PlaylistFailureLogged = false;
        LogMessage("Renown playlist %s is reachable again", g_RenownPlaylistIds[playlist]);
    }
    if (purpose == PlaylistFetch_Rotation)
    {
        if (ok)
        {
            g_PlaylistFresh = snapshot;
            g_PlaylistFreshValid = true;
        }
        FinishRenownPlaylistRotation();
        return;
    }
    if (!ok)
    {
        return;
    }
    if (purpose == PlaylistFetch_Refresh)
    {
        HandleRenownPlaylistRefresh(snapshot);
        return;
    }
    ApplyRenownPlaylistMapStart(snapshot);
}

bool ReadRenownPlaylistResponse(HTTPResponse response, const char[] error, int playlist, RenownPlaylistSnapshot snapshot)
{
    HTTPStatus status = response.Status;
    if (status == HTTPStatus_Invalid)
    {
        LogRenownPlaylistFailure("request failed: %s", error[0] != '\0' ? error : "no response");
        return false;
    }
    if (status == HTTPStatus_NotFound)
    {
        LogRenownPlaylistFailure("the API does not know playlist \"%s\" (HTTP 404)", g_RenownPlaylistIds[playlist]);
        return false;
    }
    if (status != HTTPStatus_OK)
    {
        LogRenownPlaylistFailure("the API answered HTTP %d", view_as<int>(status));
        return false;
    }
    // Reading Data from a body that is not JSON raises a native error, so a
    // proxy's HTML error page is turned away by its content type first.
    char contentType[96];
    if ((response.GetHeader("Content-Type", contentType, sizeof(contentType)) || response.GetHeader("content-type", contentType, sizeof(contentType)))
        && StrContains(contentType, "json", false) == -1)
    {
        LogRenownPlaylistFailure("the API answered with %s instead of JSON", contentType);
        return false;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (root == null)
    {
        LogRenownPlaylistFailure("the API answered with an empty body");
        return false;
    }
    char reason[128];
    if (!ParseRenownPlaylistJson(root, playlist, snapshot, reason, sizeof(reason)))
    {
        LogRenownPlaylistFailure("the API answer is not usable (%s)", reason);
        return false;
    }
    return true;
}

// Numbers are read both ways because a JSON 2 is an integer and a JSON 2.5 is
// a real, and each getter returns 0 for the other kind.
float ReadRenownJsonFloat(JSONObject json, const char[] key, float fallback)
{
    if (!json.HasKey(key) || json.IsNull(key))
    {
        return fallback;
    }
    float value = json.GetFloat(key);
    if (value == 0.0)
    {
        value = float(json.GetInt(key));
    }
    return value;
}

int ReadRenownJsonInt(JSONObject json, const char[] key, int fallback)
{
    if (!json.HasKey(key) || json.IsNull(key))
    {
        return fallback;
    }
    int value = json.GetInt(key);
    if (value == 0)
    {
        value = RoundToFloor(json.GetFloat(key));
    }
    return value;
}

bool ReadRenownJsonString(JSONObject json, const char[] key, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    if (!json.HasKey(key) || json.IsNull(key))
    {
        return false;
    }
    if (!json.GetString(key, buffer, maxlen))
    {
        buffer[0] = '\0';
        return false;
    }
    TrimString(buffer);
    return buffer[0] != '\0';
}

bool ParseRenownPlaylistMode(const char[] mode, bool &expedition)
{
    if (StrEqual(mode, "expedition", false))
    {
        expedition = true;
        return true;
    }
    if (StrEqual(mode, "rift", false))
    {
        expedition = false;
        return true;
    }
    return false;
}

int ClampRenownStartWave(int wave)
{
    if (wave < 1)
    {
        return 1;
    }
    return wave > RENOWN_MAX_WAVE_RECORDS ? RENOWN_MAX_WAVE_RECORDS : wave;
}

bool ParseRenownPlaylistJson(JSONObject root, int playlist, RenownPlaylistSnapshot snapshot, char[] reason, int reasonLength)
{
    snapshot.playlist = playlist;
    char text[256];
    if (ReadRenownJsonString(root, "playlistId", text, sizeof(text)) && !StrEqual(text, g_RenownPlaylistIds[playlist], false))
    {
        FormatEx(reason, reasonLength, "it is for playlist %s", text);
        return false;
    }
    if (!root.HasKey("inWindow") || !ReadRenownJsonString(root, "mode", text, sizeof(text)))
    {
        strcopy(reason, reasonLength, "inWindow or mode is missing");
        return false;
    }
    snapshot.inWindow = root.GetBool("inWindow");
    if (!ParseRenownPlaylistMode(text, snapshot.expedition))
    {
        FormatEx(reason, reasonLength, "unknown mode %s", text);
        return false;
    }
    if (ReadRenownJsonString(root, "popfile", snapshot.popfile, sizeof(snapshot.popfile)))
    {
        LowercaseRenownString(snapshot.popfile);
        if (!IsRenownSafePopfileName(snapshot.popfile))
        {
            strcopy(reason, reasonLength, "the popfile name has unsafe characters");
            return false;
        }
    }
    ReadRenownJsonString(root, "title", snapshot.title, sizeof(snapshot.title));
    snapshot.startWave = ClampRenownStartWave(ReadRenownJsonInt(root, "startWave", 1));

    snapshot.modifierBits = 0;
    if (ReadRenownJsonString(root, "modifierCsv", text, sizeof(text)))
    {
        snapshot.modifierBits = ParseRenownModifierCsv(text);
    }
    else if (root.HasKey("modifiers") && !root.IsNull("modifiers"))
    {
        JSONArray modifiers = view_as<JSONArray>(root.Get("modifiers"));
        if (modifiers != null)
        {
            for (int index = 0; index < modifiers.Length && index < RENOWN_MAX_MODIFIER_PARTS; index++)
            {
                if (modifiers.GetString(index, text, sizeof(text)))
                {
                    snapshot.modifierBits |= ParseRenownModifierCsv(text);
                }
            }
            delete modifiers;
        }
    }

    // xpMultiplier already includes double_xp.
    snapshot.xpMultiplier = ReadRenownJsonFloat(root, "xpMultiplier", 1.0);
    if (!(snapshot.xpMultiplier > 0.0) || snapshot.xpMultiplier > 10.0)
    {
        LogError("Renown playlist %s sent xpMultiplier %.2f; using 1", g_RenownPlaylistIds[playlist], snapshot.xpMultiplier);
        snapshot.xpMultiplier = 1.0;
    }

    int endsIn = ReadRenownJsonInt(root, "windowEndsInSeconds", -1);
    if (endsIn > 31 * 86400)
    {
        endsIn = 31 * 86400;
    }
    snapshot.windowEndsAt = endsIn >= 0 ? GetTime() + endsIn : 0;

    snapshot.nextMap[0] = '\0';
    snapshot.nextWorkshopId[0] = '\0';
    snapshot.nextPopfile[0] = '\0';
    snapshot.nextTitle[0] = '\0';
    snapshot.nextExpedition = false;
    snapshot.nextStartWave = 1;
    if (root.HasKey("next") && !root.IsNull("next"))
    {
        JSONObject next = view_as<JSONObject>(root.Get("next"));
        if (next != null)
        {
            if (ReadRenownJsonString(next, "mapId", snapshot.nextMap, sizeof(snapshot.nextMap)) && !IsRenownSafeMapName(snapshot.nextMap))
            {
                snapshot.nextMap[0] = '\0';
            }
            if (ReadRenownJsonString(next, "workshopId", snapshot.nextWorkshopId, sizeof(snapshot.nextWorkshopId)) && !IsRenownWorkshopId(snapshot.nextWorkshopId))
            {
                // An id that is not a plain number never reaches the console,
                // and the map it belongs to is not loaded under another name.
                snapshot.nextWorkshopId[0] = '\0';
                snapshot.nextMap[0] = '\0';
            }
            if (ReadRenownJsonString(next, "popfile", snapshot.nextPopfile, sizeof(snapshot.nextPopfile)))
            {
                LowercaseRenownString(snapshot.nextPopfile);
                if (!IsRenownSafePopfileName(snapshot.nextPopfile))
                {
                    snapshot.nextPopfile[0] = '\0';
                }
            }
            if (!ReadRenownJsonString(next, "title", snapshot.nextTitle, sizeof(snapshot.nextTitle)))
            {
                strcopy(snapshot.nextTitle, sizeof(snapshot.nextTitle), snapshot.nextMap);
            }
            if (ReadRenownJsonString(next, "mode", text, sizeof(text)))
            {
                ParseRenownPlaylistMode(text, snapshot.nextExpedition);
            }
            snapshot.nextStartWave = ClampRenownStartWave(ReadRenownJsonInt(next, "startWave", 1));
            delete next;
        }
    }
    return true;
}
#endif

int ParseRenownModifierCsv(const char[] csv)
{
    char parts[RENOWN_MAX_MODIFIER_PARTS][32];
    int count = ExplodeString(csv, ",", parts, sizeof(parts), sizeof(parts[]));
    int bits = 0;
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        if (parts[index][0] == '\0')
        {
            continue;
        }
        int modifier = FindRenownModifier(parts[index]);
        if (modifier == -1)
        {
            LogMessage("Renown ignores unknown playlist modifier \"%s\"", parts[index]);
            continue;
        }
        bits |= 1 << modifier;
    }
    return bits;
}

// Copies the parts of an answer that can change while a map is running:
// whether the map is still in its window, when the window ends and what comes
// next. Mode, popfile, modifiers and XP stay as they were at map start.
void CopyRenownPlaylistSchedule(RenownPlaylistSnapshot target, RenownPlaylistSnapshot source)
{
    target.inWindow = source.inWindow;
    target.windowEndsAt = source.windowEndsAt;
    strcopy(target.nextMap, sizeof(target.nextMap), source.nextMap);
    strcopy(target.nextWorkshopId, sizeof(target.nextWorkshopId), source.nextWorkshopId);
    strcopy(target.nextPopfile, sizeof(target.nextPopfile), source.nextPopfile);
    strcopy(target.nextTitle, sizeof(target.nextTitle), source.nextTitle);
    target.nextExpedition = source.nextExpedition;
    target.nextStartWave = source.nextStartWave;
}

// ---- Applying an answer at map start --------------------------------------

void ApplyRenownPlaylistMapStart(RenownPlaylistSnapshot snapshot)
{
    g_Playlist = snapshot;
    g_PlaylistActive = true;
    g_PlaylistExpiryChecked = false;

    // "rift" is Missions rules. On a non-MvM map those run as the AOT route.
    RenownMode desired = snapshot.expedition ? Mode_Expedition : (IsMvMMap() ? Mode_Rift : Mode_Aot);
    bool modeChanged = g_Mode != desired;
    if (modeChanged)
    {
        SetMode(desired);
    }
    if (IsRenownAotMap() && !g_RenownAotRuntime)
    {
        StartRenownAotRuntime();
    }

    bool popfileChanged = ApplyRenownPlaylistPopfile(snapshot.popfile);
    SetRenownModifiers(snapshot.modifierBits, snapshot.xpMultiplier);

    g_RunStartWave = (!snapshot.expedition && snapshot.startWave > 1 && IsRenownMvmRuntime()) ? snapshot.startWave : 1;
    if ((modeChanged || popfileChanged) && !IsRenownMvmWaveRunning())
    {
        // The run was set up at map start for the old mode or mission.
        StartRenownRun();
    }
    g_PlaylistJumpAttempts = 0;
    g_PlaylistNextJumpAt = 0.0;
    if (g_RunStartWave > 1)
    {
        // Give a freshly loaded popfile a moment to build its waves.
        CreateTimer(popfileChanged ? 4.0 : 2.0, Timer_RenownPlaylistJump, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
    }
    if (g_Mode == Mode_Expedition)
    {
        QueueExpeditionAutoReadyAll();
    }

    PrepareRenownPlaylistNextMap(snapshot);
    g_PlaylistPendingMap[0] = '\0';
    g_PlaylistPendingPopfile[0] = '\0';

    char modifiers[192], multiplier[16];
    FormatRenownModifierList(snapshot.modifierBits, modifiers, sizeof(modifiers));
    FormatRenownMultiplier(snapshot.xpMultiplier, multiplier, sizeof(multiplier));
    LogMessage("Renown playlist %s on %s: %s, popfile %s, start wave %d, %s, XP x%s, %s, next %s",
        g_RenownPlaylistIds[snapshot.playlist], g_CurrentMap, GetModeDisplayName(),
        snapshot.popfile[0] != '\0' ? snapshot.popfile : "(map default)", g_RunStartWave, modifiers, multiplier,
        snapshot.inWindow ? "in window" : "out of window", snapshot.nextMap[0] != '\0' ? snapshot.nextMap : "(none)");

    if (snapshot.inWindow)
    {
        g_PlaylistBlindChanges = 0;
        g_PlaylistBlindWarned = false;
        g_PlaylistOutOfWindow = false;
    }
    else
    {
        // The rotation moved on. An empty server follows it right away; a
        // server with players finishes the run first.
        g_PlaylistOutOfWindow = true;
        if (CountRenownPlaylistHumans() == 0)
        {
            BeginRenownPlaylistRotation(Rotation_Empty, false);
        }
    }

    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) >= view_as<int>(TFTeam_Red))
        {
            QueueRenownPlaylistNotice(client);
        }
    }
}

bool ApplyRenownPlaylistPopfile(const char[] popfile)
{
    if (popfile[0] == '\0' || !IsRenownMvmRuntime())
    {
        return false;
    }
    char current[RENOWN_MAX_RUN_MISSION];
    ReadRenownMvmPopfile(current, sizeof(current));
    if (StrEqual(current, popfile, false))
    {
        return false;
    }
    // A missing #base file crashes the server on the next round start.
    if (!AreRenownPopfileBasesPresent(popfile))
    {
        LogError("Renown playlist keeps %s: population %s is incomplete", current, popfile);
        return false;
    }
    ServerCommand("tf_mvm_popfile %s", popfile);
    if (g_RenownAotRuntime)
    {
        strcopy(g_RenownAotPopfile, sizeof(g_RenownAotPopfile), popfile);
    }
    char configuredMission[RENOWN_MAX_RUN_MISSION];
    GetConVarString(g_CvarMissionId, configuredMission, sizeof(configuredMission));
    if (StrEqual(configuredMission, "auto", false) || configuredMission[0] == '\0')
    {
        strcopy(g_CurrentMission, sizeof(g_CurrentMission), popfile);
        SanitizeRunIdentifier(g_CurrentMission, sizeof(g_CurrentMission));
    }
    LogMessage("Renown playlist loads popfile %s on %s (was %s)", popfile, g_CurrentMap, current[0] != '\0' ? current : "unknown");
    return true;
}

// ---- Blitz: start at a late wave -------------------------------------------

public Action Timer_RenownPlaylistJump(Handle timer, any serial)
{
    if (serial == g_PlaylistSerial)
    {
        TryRenownPlaylistStartWaveJump();
    }
    return Plugin_Stop;
}

// Safe to call often: it does nothing once the mission is at or past the
// start wave, while a wave is running, or within 10 seconds of a try.
void TryRenownPlaylistStartWaveJump()
{
    if (!g_PlaylistActive || g_RunStartWave <= 1 || g_Mode == Mode_Expedition || !IsRenownMvmRuntime() || IsRenownMvmWaveRunning())
    {
        return;
    }
    int current = ReadRenownMvmCurrentWave();
    if (current < 1)
    {
        // The objective resource is not ready yet; a later call retries.
        return;
    }
    int target = g_RunStartWave;
    int total = ReadRenownMvmTotalWaves();
    if (total > 0 && target > total)
    {
        target = total;
    }
    if (current >= target)
    {
        return;
    }
    float now = GetEngineTime();
    if (now < g_PlaylistNextJumpAt)
    {
        return;
    }
    if (g_PlaylistJumpAttempts >= RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS)
    {
        if (g_PlaylistJumpAttempts == RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS)
        {
            g_PlaylistJumpAttempts++;
            LogError("Renown could not move %s to wave %d after %d tries (still on wave %d); the run starts where TF2 left it", g_CurrentMap, target, RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS, current);
        }
        return;
    }
    g_PlaylistJumpAttempts++;
    g_PlaylistNextJumpAt = now + 10.0;
    // tf_mvm_jump_to_wave <1-based wave> <clean money percent>: the second
    // value credits that share of every skipped wave's currency, so 1.0 gives
    // the cash a team would have after collecting everything.
    char arguments[32];
    FormatEx(arguments, sizeof(arguments), "%d %.2f", target, GetConVarFloat(g_CvarBlitzCashPercent));
    if (RunRenownCheatCommand("tf_mvm_jump_to_wave", arguments))
    {
        LogMessage("Renown playlist moved %s from wave %d to wave %d", g_CurrentMap, current, target);
    }
}

// Runs a cheat-flagged server command without turning sv_cheats on: the flag
// is removed for this one command and put back right after.
bool RunRenownCheatCommand(const char[] command, const char[] arguments)
{
    int flags = GetCommandFlags(command);
    if (flags == INVALID_FCVAR_FLAGS)
    {
        LogError("Renown needs the %s command, which this server does not have", command);
        return false;
    }
    SetCommandFlags(command, flags & ~FCVAR_CHEAT);
    ServerCommand("%s %s", command, arguments);
    ServerExecute();
    SetCommandFlags(command, flags);
    return true;
}

// ---- Rotation ---------------------------------------------------------------

// A Mission was completed or an Expedition wiped: move on to the next map.
void OnRenownPlaylistRunEnded()
{
    if (GetConfiguredRenownPlaylist() >= 0)
    {
        BeginRenownPlaylistRotation(Rotation_RunEnd, true);
    }
}

void BeginRenownPlaylistRotation(RenownRotationReason reason, bool refresh)
{
    if (g_PlaylistRotationStage != Rotation_Idle)
    {
        return;
    }
    if (reason == Rotation_Empty)
    {
        if (GetEngineTime() < g_PlaylistNextEmptyRotationAt)
        {
            return;
        }
        if (g_PlaylistBlindChanges >= RENOWN_PLAYLIST_MAX_BLIND_CHANGES)
        {
            if (!g_PlaylistBlindWarned)
            {
                g_PlaylistBlindWarned = true;
                LogError("Renown playlist: the last %d maps were all outside the playlist window. Staying on %s instead of changing again; check the schedule and the installed maps.", RENOWN_PLAYLIST_MAX_BLIND_CHANGES, g_CurrentMap);
            }
            return;
        }
        g_PlaylistNextEmptyRotationAt = GetEngineTime() + RENOWN_PLAYLIST_EMPTY_COOLDOWN;
    }
    g_PlaylistRotationStage = Rotation_Fetching;
    g_PlaylistRotationReason = reason;
    g_PlaylistFreshValid = false;
    if (refresh && RequestRenownPlaylistState(PlaylistFetch_Rotation))
    {
        CreateTimer(RENOWN_PLAYLIST_FETCH_FALLBACK, Timer_RenownPlaylistRotationFallback, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
        return;
    }
    FinishRenownPlaylistRotation();
}

public Action Timer_RenownPlaylistRotationFallback(Handle timer, any serial)
{
    // The fresh answer did not arrive in time; go with what this map knows.
    if (serial == g_PlaylistSerial && g_PlaylistRotationStage == Rotation_Fetching)
    {
        FinishRenownPlaylistRotation();
    }
    return Plugin_Stop;
}

void FinishRenownPlaylistRotation()
{
    if (g_PlaylistRotationStage != Rotation_Fetching)
    {
        return;
    }
    char map[PLATFORM_MAX_PATH], popfile[RENOWN_MAX_RUN_MISSION], title[RENOWN_PLAYLIST_TITLE_LENGTH];
    RenownRotationReason reason = g_PlaylistRotationReason;
    if (reason == Rotation_AdminOff)
    {
        strcopy(map, sizeof(map), g_CurrentMap);
        popfile[0] = '\0';
        strcopy(title, sizeof(title), g_CurrentMap);
    }
    else if (reason == Rotation_Admin)
    {
        if (g_PlaylistFreshValid && g_PlaylistFresh.inWindow)
        {
            // This map is in the new playlist's window: reload it so the
            // playlist's rules apply from a clean start.
            strcopy(map, sizeof(map), g_CurrentMap);
            strcopy(popfile, sizeof(popfile), g_PlaylistFresh.popfile);
            strcopy(title, sizeof(title), g_PlaylistFresh.title[0] != '\0' ? g_PlaylistFresh.title : g_CurrentMap);
        }
        else if (g_PlaylistFreshValid && g_PlaylistFresh.nextMap[0] != '\0')
        {
            strcopy(map, sizeof(map), g_PlaylistFresh.nextMap);
            strcopy(popfile, sizeof(popfile), g_PlaylistFresh.nextPopfile);
            strcopy(title, sizeof(title), g_PlaylistFresh.nextTitle);
        }
        else
        {
            // No answer: reload, and the map start asks again.
            strcopy(map, sizeof(map), g_CurrentMap);
            popfile[0] = '\0';
            strcopy(title, sizeof(title), g_CurrentMap);
        }
    }
    else
    {
        if (g_PlaylistFreshValid)
        {
            if (g_PlaylistActive)
            {
                CopyRenownPlaylistSchedule(g_Playlist, g_PlaylistFresh);
            }
            strcopy(map, sizeof(map), g_PlaylistFresh.nextMap);
            strcopy(popfile, sizeof(popfile), g_PlaylistFresh.nextPopfile);
            strcopy(title, sizeof(title), g_PlaylistFresh.nextTitle);
        }
        else if (g_PlaylistActive)
        {
            strcopy(map, sizeof(map), g_Playlist.nextMap);
            strcopy(popfile, sizeof(popfile), g_Playlist.nextPopfile);
            strcopy(title, sizeof(title), g_Playlist.nextTitle);
        }
        else
        {
            map[0] = '\0';
        }
    }

    if (map[0] == '\0')
    {
        // Nothing is known about the next map, so keep playing this one.
        g_PlaylistRotationStage = Rotation_Idle;
        return;
    }
    char level[PLATFORM_MAX_PATH], workshopId[RENOWN_WORKSHOP_ID_LENGTH];
    GetRenownPlaylistWorkshopId(map, workshopId, sizeof(workshopId));
    if (!IsRenownSafeMapName(map) || !GetRenownLevelName(map, workshopId, level, sizeof(level)))
    {
        if (!StrEqual(map, g_PlaylistMissingMapLogged))
        {
            strcopy(g_PlaylistMissingMapLogged, sizeof(g_PlaylistMissingMapLogged), map);
            LogError("Renown playlist wants map %s, which is not installed on this server. Staying on %s.", map, g_CurrentMap);
        }
        g_PlaylistRotationStage = Rotation_Idle;
        return;
    }

    float delay = RENOWN_PLAYLIST_ADMIN_DELAY;
    if (reason == Rotation_RunEnd)
    {
        delay = GetConVarFloat(g_CvarPlaylistRotateDelay);
    }
    else if (reason == Rotation_Empty)
    {
        delay = RENOWN_PLAYLIST_EMPTY_DELAY;
        g_PlaylistBlindChanges++;
    }
    strcopy(g_PlaylistPendingMap, sizeof(g_PlaylistPendingMap), map);
    strcopy(g_PlaylistPendingLevel, sizeof(g_PlaylistPendingLevel), level);
    strcopy(g_PlaylistPendingPopfile, sizeof(g_PlaylistPendingPopfile), popfile);
    g_PlaylistRotationStage = Rotation_Scheduled;
    CreateTimer(delay, Timer_RenownPlaylistChangeLevel, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);

    int seconds = RoundToNearest(delay);
    if (reason == Rotation_RunEnd)
    {
        RenownChatAll("Next: {value}%s{reset} on %s. Changing map in %d seconds.", title, map, seconds);
        char announcement[192];
        FormatEx(announcement, sizeof(announcement), "NEXT UP\n%s\n%s in %d seconds", title, map, seconds);
        ShowRenownAnnouncement(announcement);
    }
    else if (reason == Rotation_Admin)
    {
        int configured = GetConfiguredRenownPlaylist();
        RenownChatAll("An admin moved this server to {value}%s{reset}. Loading {value}%s{reset} on %s in %d seconds.", configured >= 0 ? g_RenownPlaylistLabels[configured] : "a new playlist", title, map, seconds);
    }
    else if (reason == Rotation_AdminOff)
    {
        RenownChatAll("An admin took this server off its playlist. Reloading the map in %d seconds.", seconds);
    }
    LogMessage("Renown playlist changes map to %s%s%s in %.0f seconds", map, popfile[0] != '\0' ? " with popfile " : "", popfile, delay);
}

public Action Timer_RenownPlaylistChangeLevel(Handle timer, any serial)
{
    if (serial != g_PlaylistSerial || g_PlaylistRotationStage != Rotation_Scheduled)
    {
        return Plugin_Stop;
    }
    char level[PLATFORM_MAX_PATH];
    if (g_PlaylistPendingLevel[0] == '\0' || FindMap(g_PlaylistPendingLevel, level, sizeof(level)) == FindMap_NotFound)
    {
        g_PlaylistRotationStage = Rotation_Idle;
        return Plugin_Stop;
    }
    ForceChangeLevel(g_PlaylistPendingLevel, "Renown playlist rotation");
    return Plugin_Stop;
}

public Action Timer_RenownPlaylistTick(Handle timer)
{
    if (GetConfiguredRenownPlaylist() < 0 || g_PlaylistRotationStage != Rotation_Idle)
    {
        return Plugin_Continue;
    }
    int humans = CountRenownPlaylistHumans();
    if (!g_PlaylistActive)
    {
        // The map-start request failed. Ask again now and then, but only
        // while nobody is playing, so a late answer never changes a live run.
        if (humans == 0 && GetEngineTime() >= g_PlaylistNextRetryAt)
        {
            g_PlaylistNextRetryAt = GetEngineTime() + RENOWN_PLAYLIST_RETRY_SECONDS;
            RequestRenownPlaylistState(PlaylistFetch_MapStart);
        }
        return Plugin_Continue;
    }
    if (!g_PlaylistExpiryChecked && g_Playlist.windowEndsAt > 0 && GetTime() >= g_Playlist.windowEndsAt)
    {
        // The window ended. Ask whether this map is in the new one.
        g_PlaylistExpiryChecked = true;
        RequestRenownPlaylistState(PlaylistFetch_Refresh);
        return Plugin_Continue;
    }
    if (g_PlaylistOutOfWindow && humans == 0)
    {
        BeginRenownPlaylistRotation(Rotation_Empty, true);
    }
    return Plugin_Continue;
}

void HandleRenownPlaylistRefresh(RenownPlaylistSnapshot snapshot)
{
    if (!g_PlaylistActive)
    {
        return;
    }
    CopyRenownPlaylistSchedule(g_Playlist, snapshot);
    if (snapshot.inWindow)
    {
        // This map is in the new window too; check again when that one ends.
        g_PlaylistExpiryChecked = false;
        return;
    }
    bool announce = !g_PlaylistOutOfWindow;
    g_PlaylistOutOfWindow = true;
    PrepareRenownPlaylistNextMap(snapshot);
    if (CountRenownPlaylistHumans() == 0)
    {
        BeginRenownPlaylistRotation(Rotation_Empty, false);
    }
    else if (announce)
    {
        RenownChatAll("The {value}%s{reset} rotation has moved on. After this run the server goes to {value}%s{reset} on %s.", g_RenownPlaylistLabels[g_Playlist.playlist], g_Playlist.nextTitle, g_Playlist.nextMap);
    }
}

// ---- Modifiers ---------------------------------------------------------------

void SetRenownModifiers(int bits, float xpMultiplier)
{
    g_RenownModifierBits = bits;
    g_RenownPlaylistXpMultiplier = xpMultiplier > 0.0 ? xpMultiplier : 1.0;
    if (RenownModifierActive(Modifier_LowGravity))
    {
        ApplyRenownLowGravity();
    }
    else
    {
        RestoreRenownLowGravity();
    }
    if (RenownModifierActive(Modifier_Hardcore))
    {
        RemoveRenownReviveMarkersForHardcore();
    }
    else
    {
        ReleaseRenownHardcoreLock(false);
    }
}

void ClearRenownModifiers()
{
    SetRenownModifiers(0, 1.0);
}

void ApplyRenownLowGravity()
{
    if (g_CvarGravity == null)
    {
        return;
    }
    if (!g_LowGravityApplied)
    {
        g_LowGravityOriginal = g_CvarGravity.FloatValue;
        if (g_LowGravityOriginal <= 0.0)
        {
            g_LowGravityOriginal = 800.0;
        }
        g_LowGravityApplied = true;
    }
    // Not announced through the cvar notice; the playlist line says it.
    g_CvarGravity.SetFloat(g_LowGravityOriginal * RENOWN_LOW_GRAVITY_SCALE, true, false);
}

void RestoreRenownLowGravity()
{
    if (!g_LowGravityApplied)
    {
        return;
    }
    g_LowGravityApplied = false;
    if (g_CvarGravity != null)
    {
        g_CvarGravity.SetFloat(g_LowGravityOriginal, true, false);
    }
}

// Glass Cannon. Called from OnTakeDamage for players and tanks. Returns true
// when the damage was changed.
bool ApplyRenownGlassCannon(int victim, int attacker, float &damage)
{
    if (!RenownModifierActive(Modifier_GlassCannon) || victim == attacker || attacker < 1 || attacker > MaxClients || !IsClientInGame(attacker))
    {
        return false;
    }
    bool attackerIsMerc = IsRenownPlayer(attacker) && GetClientTeam(attacker) == view_as<int>(TFTeam_Red);
    if (attackerIsMerc)
    {
        // Robots and tanks.
        bool robot = victim > MaxClients || (IsClientInGame(victim) && GetClientTeam(victim) == view_as<int>(TFTeam_Blue));
        if (robot)
        {
            damage *= RENOWN_GLASS_CANNON_SCALE;
            return true;
        }
        return false;
    }
    if (victim >= 1 && victim <= MaxClients && IsRenownPlayer(victim) && GetClientTeam(attacker) == view_as<int>(TFTeam_Blue))
    {
        damage *= RENOWN_GLASS_CANNON_SCALE;
        return true;
    }
    return false;
}

public Action OnRenownTankTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    return ApplyRenownGlassCannon(victim, attacker, damage) ? Plugin_Changed : Plugin_Continue;
}

void HandleRenownPlaylistEntityCreated(int entity, const char[] classname)
{
    if (entity > MaxClients && StrEqual(classname, "tank_boss", false))
    {
        SDKHook(entity, SDKHook_OnTakeDamage, OnRenownTankTakeDamage);
    }
}

// Elite Surge: called with the rolled tier of every decorated robot.
RenownTier ApplyRenownEliteSurge(RenownTier tier)
{
    if (!RenownModifierActive(Modifier_EliteSurge))
    {
        return tier;
    }
    int raised = view_as<int>(tier) + RENOWN_ELITE_SURGE_GRADES;
    if (raised > view_as<int>(Tier_Elite))
    {
        raised = view_as<int>(Tier_Elite);
    }
    return view_as<RenownTier>(raised);
}

int GetRenownClientMaxHealth(int client)
{
    // The player resource includes max-health upgrades and attributes.
    int resource = GetPlayerResourceEntity();
    if (resource > 0 && IsValidEntity(resource) && HasEntProp(resource, Prop_Send, "m_iMaxHealth"))
    {
        int maxHealth = GetEntProp(resource, Prop_Send, "m_iMaxHealth", _, client);
        if (maxHealth > 0)
        {
            return maxHealth;
        }
    }
    if (HasEntProp(client, Prop_Data, "m_iMaxHealth"))
    {
        return GetEntProp(client, Prop_Data, "m_iMaxHealth");
    }
    return 0;
}

// Bloodlust: a merc who destroys a robot gets 40 health, up to their max.
void ApplyRenownBloodlustKill(int attacker, int victim, int deathFlags)
{
    if (!RenownModifierActive(Modifier_Bloodlust) || (deathFlags & RENOWN_DEATHFLAG_DEADRINGER) != 0)
    {
        return;
    }
    if (victim < 1 || victim > MaxClients || !IsClientInGame(victim) || !IsFakeClient(victim) || GetClientTeam(victim) != view_as<int>(TFTeam_Blue))
    {
        return;
    }
    if (!IsRenownPlayer(attacker) || !IsPlayerAlive(attacker) || GetClientTeam(attacker) != view_as<int>(TFTeam_Red))
    {
        return;
    }
    int health = GetClientHealth(attacker);
    int maxHealth = GetRenownClientMaxHealth(attacker);
    if (maxHealth <= 0 || health >= maxHealth)
    {
        return;
    }
    int healed = health + RENOWN_BLOODLUST_HEAL;
    SetEntityHealth(attacker, healed > maxHealth ? maxHealth : healed);
}

// Hardcore: no grave revives, and a merc who goes down during a wave stays
// down until it ends. TF2 respawns players by the team respawn wave time, so
// RED's is held very high while a wave runs and put back when it ends.
bool IsRenownHardcoreRespawnLockSupported()
{
    if (!g_HardcoreRespawnPropChecked)
    {
        g_HardcoreRespawnPropChecked = true;
        g_HardcoreRespawnPropOk = FindSendPropInfo("CTFGameRulesProxy", "m_TeamRespawnWaveTimes") != -1;
        if (!g_HardcoreRespawnPropOk)
        {
            LogError("Renown cannot find m_TeamRespawnWaveTimes; Hardcore will remove revives but cannot hold respawns until the wave ends");
        }
    }
    return g_HardcoreRespawnPropOk && FindEntityByClassname(-1, "tf_gamerules") != -1;
}

void OnRenownHardcoreDeath(int client)
{
    if (!RenownModifierActive(Modifier_Hardcore) || !IsRenownMvmWaveRunning() || !IsRenownHardcoreRespawnLockSupported())
    {
        return;
    }
    if (!g_HardcoreLockActive)
    {
        g_HardcoreSavedRespawnTime = GameRules_GetPropFloat("m_TeamRespawnWaveTimes", view_as<int>(TFTeam_Red));
        g_HardcoreLockActive = true;
    }
    GameRules_SetPropFloat("m_TeamRespawnWaveTimes", RENOWN_HARDCORE_RESPAWN_LOCK, view_as<int>(TFTeam_Red), true);
    PrintHintText(client, "Hardcore: no revives\nYou are back when this wave ends");
}

// Runs every RENOWN_HEALTH_TICK. TF2 resets the respawn time on its own at
// some wave events, so the lock is put back if anything changed it.
void TickRenownHardcoreLock()
{
    if (!g_HardcoreLockActive)
    {
        return;
    }
    if (!RenownModifierActive(Modifier_Hardcore) || !IsRenownMvmWaveRunning())
    {
        ReleaseRenownHardcoreLock(true);
        return;
    }
    if (FindEntityByClassname(-1, "tf_gamerules") == -1)
    {
        return;
    }
    if (GameRules_GetPropFloat("m_TeamRespawnWaveTimes", view_as<int>(TFTeam_Red)) < RENOWN_HARDCORE_RESPAWN_LOCK - 1.0)
    {
        GameRules_SetPropFloat("m_TeamRespawnWaveTimes", RENOWN_HARDCORE_RESPAWN_LOCK, view_as<int>(TFTeam_Red), true);
    }
}

void ReleaseRenownHardcoreLock(bool respawnDowned)
{
    if (!g_HardcoreLockActive)
    {
        return;
    }
    g_HardcoreLockActive = false;
    if (FindEntityByClassname(-1, "tf_gamerules") != -1)
    {
        GameRules_SetPropFloat("m_TeamRespawnWaveTimes", g_HardcoreSavedRespawnTime, view_as<int>(TFTeam_Red), true);
    }
    if (respawnDowned)
    {
        CreateTimer(0.5, Timer_RespawnRenownHardcoreDowned, g_PlaylistSerial, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RespawnRenownHardcoreDowned(Handle timer, any serial)
{
    if (serial != g_PlaylistSerial)
    {
        return Plugin_Stop;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red) && !IsPlayerAlive(client))
        {
            TF2_RespawnPlayer(client);
        }
    }
    return Plugin_Stop;
}

void RemoveRenownReviveMarkersForHardcore()
{
    int marker = -1;
    while ((marker = FindEntityByClassname(marker, "entity_revive_marker")) != -1)
    {
        AcceptEntityInput(marker, "Kill");
    }
}

public void Frame_KillRenownReviveMarker(any reference)
{
    int marker = EntRefToEntIndex(reference);
    if (marker != INVALID_ENT_REFERENCE && IsValidEntity(marker))
    {
        AcceptEntityInput(marker, "Kill");
    }
}

// Credit XP: the playlist multiplier (which already includes double_xp) is
// added as its own bonus on top of the credits. The weekly 2x bank and Credit
// Surge are each based on the raw credits too, so nothing is multiplied twice.
int GetRenownPlaylistXpBonus(int credits)
{
    float multiplier = g_RenownPlaylistXpMultiplier;
    if (credits <= 0 || multiplier == 1.0)
    {
        return 0;
    }
    return RoundToFloor(float(credits) * (multiplier - 1.0));
}

int ApplyRenownPlaylistXpMultiplier(int xp)
{
    if (xp <= 0 || g_RenownPlaylistXpMultiplier == 1.0)
    {
        return xp;
    }
    float scaled = float(xp) * g_RenownPlaylistXpMultiplier;
    return scaled >= 2147483520.0 ? 2147483647 : RoundToFloor(scaled);
}

// ---- Telling players -----------------------------------------------------------

void QueueRenownPlaylistNotice(int client)
{
    if (!g_PlaylistActive || !IsRenownPlayer(client) || GetClientTeam(client) < view_as<int>(TFTeam_Red))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_PlaylistNoticeUserId[client] == userId)
    {
        return;
    }
    g_PlaylistNoticeUserId[client] = userId;
    CreateTimer(RENOWN_PLAYLIST_NOTICE_DELAY, Timer_RenownPlaylistNotice, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownPlaylistNotice(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0 && g_PlaylistActive && IsRenownPlayer(client))
    {
        PrintRenownPlaylistSummary(client, false);
    }
    return Plugin_Stop;
}

void GetRenownPlaylistCurrentLabel(char[] buffer, int maxlen)
{
    char title[RENOWN_PLAYLIST_TITLE_LENGTH];
    strcopy(title, sizeof(title), g_Playlist.title[0] != '\0' ? g_Playlist.title : g_CurrentMap);
    if (g_Mode == Mode_Expedition)
    {
        FormatEx(buffer, maxlen, "endless Expedition on %s", title);
    }
    else if (g_RunStartWave > 1)
    {
        FormatEx(buffer, maxlen, "%s from wave %d", title, g_RunStartWave);
    }
    else
    {
        strcopy(buffer, maxlen, title);
    }
}

// The full picture. asCommand answers like a command (console gets plain
// text); otherwise it is a chat notice.
void PrintRenownPlaylistSummary(int client, bool asCommand)
{
    int configured = GetConfiguredRenownPlaylist();
    if (configured < 0)
    {
        RenownSay(client, asCommand, "This server is not on a playlist. It runs {value}%s{reset} on %s.", GetModeDisplayName(), g_CurrentMap);
        return;
    }
    if (!g_PlaylistActive)
    {
        RenownSay(client, asCommand, "{value}%s{reset}: the schedule could not be reached, so this map runs plain %s rules.", g_RenownPlaylistLabels[configured], GetModeDisplayName());
        return;
    }
    char current[192];
    GetRenownPlaylistCurrentLabel(current, sizeof(current));
    RenownSay(client, asCommand, "{value}%s{reset}: %s.", g_RenownPlaylistLabels[g_Playlist.playlist], current);
    bool anyModifier = false;
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        if (RenownModifierActive(view_as<RenownModifier>(index)))
        {
            anyModifier = true;
            RenownSay(client, asCommand, "{value}%s{reset}: %s", g_RenownModifierLabels[index], g_RenownModifierDescriptions[index]);
        }
    }
    if (!anyModifier && asCommand)
    {
        RenownSay(client, asCommand, "No modifiers this window.");
    }
    if (g_RenownPlaylistXpMultiplier != 1.0)
    {
        char multiplier[16];
        FormatRenownMultiplier(g_RenownPlaylistXpMultiplier, multiplier, sizeof(multiplier));
        RenownSay(client, asCommand, "Credits are worth {value}%sx{reset} Renown XP here.", multiplier);
    }
    if (asCommand && g_Playlist.windowEndsAt > 0)
    {
        int left = g_Playlist.windowEndsAt - GetTime();
        if (left > 0)
        {
            char duration[32];
            FormatRenownDuration(left, duration, sizeof(duration));
            RenownSay(client, asCommand, "This window ends in {value}%s{reset}.", duration);
        }
        else
        {
            RenownSay(client, asCommand, "This window has ended; the next one is being loaded.");
        }
    }
    if (g_PlaylistOutOfWindow)
    {
        RenownSay(client, asCommand, "{error}This map has left the rotation.{reset} After this run: {value}%s{reset} on %s.", g_Playlist.nextTitle, g_Playlist.nextMap);
    }
    else if (g_Playlist.nextMap[0] != '\0')
    {
        if (asCommand)
        {
            RenownSay(client, asCommand, "Next: {value}%s{reset} on %s.", g_Playlist.nextTitle, g_Playlist.nextMap);
        }
        else
        {
            RenownSay(client, asCommand, "Next: {value}%s{reset} on %s. Type {value}!playlist{reset} for details.", g_Playlist.nextTitle, g_Playlist.nextMap);
        }
    }
}

// One line at the start of every wave.
void AnnounceRenownPlaylistWave()
{
    if (!g_PlaylistActive)
    {
        return;
    }
    char modifiers[192];
    FormatRenownModifierList(g_RenownModifierBits, modifiers, sizeof(modifiers));
    if (g_Playlist.nextMap[0] == '\0')
    {
        RenownChatAll("{value}%s{reset} | %s", g_RenownPlaylistLabels[g_Playlist.playlist], modifiers);
    }
    else if (g_PlaylistOutOfWindow)
    {
        RenownChatAll("{value}%s{reset} | %s | Last run here, then {value}%s{reset}", g_RenownPlaylistLabels[g_Playlist.playlist], modifiers, g_Playlist.nextTitle);
    }
    else
    {
        RenownChatAll("{value}%s{reset} | %s | Next: {value}%s{reset} on %s", g_RenownPlaylistLabels[g_Playlist.playlist], modifiers, g_Playlist.nextTitle, g_Playlist.nextMap);
    }
}

// ---- Commands ----------------------------------------------------------------

public Action CommandRenownPlaylistInfo(int client, int args)
{
    PrintRenownPlaylistSummary(client, true);
    return Plugin_Handled;
}

public Action CommandRenownPlaylistSwitch(int client, int args)
{
    if (args < 1)
    {
        char current[64];
        GetConVarString(g_CvarPlaylist, current, sizeof(current));
        RenownReply(client, "Usage: sm_renown_playlist <missions|expeditions|blitz|elite|off|default>. Current: %s%s.", current[0] != '\0' ? current : "off", g_PlaylistAdminOverrideSet ? " (set by an admin)" : "");
        return Plugin_Handled;
    }
    char id[32];
    GetCmdArg(1, id, sizeof(id));
    TrimString(id);
    LowercaseRenownString(id);
    if (StrEqual(id, "default"))
    {
        // Hand control back to server.cfg / renown.cfg from the next map on.
        g_PlaylistAdminOverrideSet = false;
        g_PlaylistAdminOverride[0] = '\0';
        LogAction(client, -1, "\"%L\" handed the Renown playlist back to the server config", client);
        RenownReply(client, "The server config decides the playlist again from the next map on.");
        return Plugin_Handled;
    }
    bool off = StrEqual(id, "off") || StrEqual(id, "none");
    int playlist = off ? -1 : FindRenownPlaylist(id);
    if (!off && playlist == -1)
    {
        RenownReply(client, "{error}Unknown playlist %s.{reset} Use missions, expeditions, blitz, elite, off or default.", id);
        return Plugin_Handled;
    }
    g_PlaylistAdminOverrideSet = true;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), off ? "" : g_RenownPlaylistIds[playlist]);
    // Drop anything in flight for the old playlist, including a scheduled
    // map change.
    g_PlaylistSerial++;
    g_PlaylistRotationStage = Rotation_Idle;
    g_PlaylistBlindChanges = 0;
    g_PlaylistBlindWarned = false;
    g_PlaylistFailureLogged = false;
    SetConVarString(g_CvarPlaylist, off ? "" : g_RenownPlaylistIds[playlist]);
    LogAction(client, -1, "\"%L\" set the Renown playlist to %s", client, off ? "off" : g_RenownPlaylistIds[playlist]);
    if (off)
    {
        RenownReply(client, "Playlist off. Reloading %s with renown_mode rules.", g_CurrentMap);
        BeginRenownPlaylistRotation(Rotation_AdminOff, false);
    }
    else
    {
        RenownReply(client, "Playlist set to {value}%s{reset}. Asking the schedule, then reloading.", g_RenownPlaylistLabels[playlist]);
        BeginRenownPlaylistRotation(Rotation_Admin, true);
    }
    return Plugin_Handled;
}
