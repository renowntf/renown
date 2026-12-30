#if defined _RENOWN_PLAYER_MISSION_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYER_MISSION_INCLUDED

// Mission workshop missions on a Renown server (renowntf/renown#360).
//
// A party starts a shared mission from its page. The API makes a free server
// private for the party and orders the mission in the heartbeat answer:
//
//   "workshop": { "id": ..., "map": ..., "order": ... }   play this one
//   "workshop": null                                       none, or no more
//
// An answer without the field (an older API, or a failed read) changes
// nothing. The server changes to the map, fetches the mission's file with the
// order from GET /api/renown/server-workshop-mission, checks it whole
// (player_mission_pop.inc) and loads it with tf_mvm_popfile. The API checks
// that the mission is still shared at both moments. The heartbeat says how
// far the order is: { "order", "state": loading | ready | over | failed }.
//
// Such a run is worth nothing: anyone can make an easy mission. The whole map
// is paused as with sv_cheats on (cheats_guard.inc), so no XP, stats, drops,
// contracts, records or sync, until the next map starts. The run timer, the
// end screen, the match rating and the leaver report leave it out themselves,
// and the API refuses its reports on its own (workshop-run-store.ts). The same
// goes for a workshop mission that was loaded without an order (#890): paused
// from then on, until the next map starts.
//
// While an order holds the server its playlist rests
// (GetConfiguredRenownPlaylist answers none). When the mission is won, or the
// API ends the run, the playlist changes to its next map.
//
// The order never waits on a live run: with a wave being played, or somebody
// on the server the API did not list, it is refused.
// This file holds the order; player_mission_load.inc its map, file and end.
// Included from gauntlet.inc, after gauntlet_mission.inc.

// Seconds: mercs read the notice before the map changes, the answer, TF2's
// load, and a merc on the team while TF2 still plays another mission.
#define RENOWN_PLAYER_MISSION_NOTICE 8.0
#define RENOWN_PLAYER_MISSION_WAIT 15.0
#define RENOWN_PLAYER_MISSION_LOAD 15.0
#define RENOWN_PLAYER_MISSION_PROOF 40.0
// Whole seconds: at a map start the mission's name can still be the last map's.
#define RENOWN_PLAYER_MISSION_SETTLE 30
// Fetches before giving up, and map changes.
#define RENOWN_PLAYER_MISSION_FETCHES 4
#define RENOWN_PLAYER_MISSION_CHANGES 2

// How far the held order is. Kept in the cvar, so a plugin reload knows it.
enum RenownPlayerMissionStep
{
    PlayerMissionStep_None = 0,
    // The map still has to change.
    PlayerMissionStep_Go,
    // On its map.
    PlayerMissionStep_Here,
    // Over, and its map is still running.
    PlayerMissionStep_Over
}

// What this map did with it.
enum RenownPlayerMissionStage
{
    PlayerMissionStage_None = 0,
    PlayerMissionStage_Wanted,
    PlayerMissionStage_Asked,
    // TF2 was told to load it.
    PlayerMissionStage_Loading,
    PlayerMissionStage_Ready
}

char g_RenownPlayerMissionStepNames[][] = { "", "go", "here", "over" };

ConVar g_CvarPlayerMissionOrder;
RenownPlayerMissionStep g_PlayerMissionStep = PlayerMissionStep_None;
char g_PlayerMissionId[RENOWN_PLAYER_MISSION_ID_LENGTH + 1];
char g_PlayerMissionOrder[RENOWN_PLAYER_MISSION_ID_LENGTH + 1];
char g_PlayerMissionMap[64];
// The heartbeat whose answer brought the order: an older one's "none" is late.
int g_PlayerMissionTakenAt;
int g_PlayerMissionChanges;
// An answer had the field, so the API knows it. An older one refuses a whole
// heartbeat with a field it does not know.
bool g_PlayerMissionApiKnows;

// This map was started for a workshop mission: paused until the next one.
bool g_PlayerMissionHere;
// One was loaded on this map without an order: paused from then on.
bool g_PlayerMissionNamed;
// Seconds this map has run.
int g_PlayerMissionTicks;
RenownPlayerMissionStage g_PlayerMissionStage = PlayerMissionStage_None;
// Counts the fetches and map changes: an answer to an older one is dropped.
int g_PlayerMissionSerial;
int g_PlayerMissionFetches;
int g_PlayerMissionWaves;
// Engine time: when to ask, or when to stop waiting.
float g_PlayerMissionAt;
bool g_PlayerMissionProven;
float g_PlayerMissionMercSince;
// The API ended the run: over once no wave is being played.
bool g_PlayerMissionEndWanted;
Handle g_PlayerMissionTimer;

// The last order that is done with, and what the API still has to hear.
char g_PlayerMissionDoneOrder[RENOWN_PLAYER_MISSION_ID_LENGTH + 1];
char g_PlayerMissionDoneState[8];
char g_PlayerMissionDoneReason[96];
bool g_PlayerMissionDoneUnheard;
int g_PlayerMissionDoneAt;

// ---- Rules, no game state (player_mission_tests.inc) -------------------------

// "<mission id> <map> <order> <step>", as the cvar keeps it.
bool ReadRenownPlayerMissionCvar(const char[] value, char[] id, int idLength, char[] map, int mapLength, char[] order, int orderLength, RenownPlayerMissionStep &step)
{
    char parts[5][64];
    step = PlayerMissionStep_None;
    if (ExplodeString(value, " ", parts, sizeof(parts), sizeof(parts[])) != 4 || !IsRenownPlayerMissionId(parts[0]) || !IsRenownPlayerMissionMapName(parts[1]) || !IsRenownPlayerMissionId(parts[2]))
    {
        return false;
    }
    for (int index = 1; index < sizeof(g_RenownPlayerMissionStepNames); index++)
    {
        if (StrEqual(parts[3], g_RenownPlayerMissionStepNames[index]))
        {
            step = view_as<RenownPlayerMissionStep>(index);
        }
    }
    strcopy(id, idLength, parts[0]);
    strcopy(map, mapLength, parts[1]);
    strcopy(order, orderLength, parts[2]);
    return step != PlayerMissionStep_None;
}

// An answer worth another try: the API restarts, or the network failed. A
// refusal (the mission was taken down, the order is over) is final.
bool ShouldRenownRetryPlayerMission(int status, int fetches)
{
    return (status == 0 || status == 429 || status >= 500) && fetches < RENOWN_PLAYER_MISSION_FETCHES;
}

// ---- What the rest of the plugin asks ----------------------------------------

// An order holds this server: its playlist rests.
bool IsRenownPlayerMissionHeld()
{
    return g_PlayerMissionStep == PlayerMissionStep_Go || g_PlayerMissionStep == PlayerMissionStep_Here;
}

// This map runs a workshop mission, or did: nothing on it counts.
bool IsRenownPlayerMissionMap()
{
    return g_PlayerMissionHere || g_PlayerMissionNamed;
}

// ---- Setup -------------------------------------------------------------------

void CreateRenownPlayerMissionConVars()
{
    g_CvarPlayerMissionOrder = CreateConVar("renown_workshop_order", "", "Set by Renown: the Mission workshop mission a party started here. Do not set it in a config.", FCVAR_DONTRECORD);
    char value[160];
    g_CvarPlayerMissionOrder.GetString(value, sizeof(value));
    // After a reload of this plugin: the order the last build held.
    if (ReadRenownPlayerMissionCvar(value, g_PlayerMissionId, sizeof(g_PlayerMissionId), g_PlayerMissionMap, sizeof(g_PlayerMissionMap), g_PlayerMissionOrder, sizeof(g_PlayerMissionOrder), g_PlayerMissionStep))
    {
        LogMessage("Renown keeps workshop mission %s over the plugin reload (order %s)", g_PlayerMissionId, g_PlayerMissionOrder);
    }
}

void SetRenownPlayerMissionStep(RenownPlayerMissionStep step)
{
    g_PlayerMissionStep = step;
    char value[160];
    if (step != PlayerMissionStep_None)
    {
        FormatEx(value, sizeof(value), "%s %s %s %s", g_PlayerMissionId, g_PlayerMissionMap, g_PlayerMissionOrder, g_RenownPlayerMissionStepNames[step]);
    }
    if (g_CvarPlayerMissionOrder != null)
    {
        g_CvarPlayerMissionOrder.SetString(value);
    }
}

// ---- The order ---------------------------------------------------------------

#if defined _ripext_included_
// The heartbeat answer (heartbeat.inc). `sequence` is the heartbeat's own.
void ApplyRenownPlayerMissionAnswer(JSONObject root, int sequence)
{
    if (root == null || !root.HasKey("workshop"))
    {
        return;
    }
    g_PlayerMissionApiKnows = true;
    if (root.IsNull("workshop"))
    {
        NoteRenownPlayerMissionNone(sequence);
        return;
    }
    JSONObject workshop = view_as<JSONObject>(root.Get("workshop"));
    char id[64], map[64], order[64];
    bool whole = workshop.GetString("id", id, sizeof(id)) && workshop.GetString("map", map, sizeof(map)) && workshop.GetString("order", order, sizeof(order));
    delete workshop;
    if (!whole || !IsRenownPlayerMissionId(id) || !IsRenownPlayerMissionId(order) || !IsRenownPlayerMissionMapName(map))
    {
        LogError("Renown sent a workshop order this server cannot read");
        return;
    }
    TakeRenownPlayerMissionOrder(id, map, order, sequence);
}

// "workshop" in the heartbeat: the order held here and how far it is, or the
// one just done with, until an answer shows the API heard it.
void AddRenownPlayerMissionReport(JSONObject payload)
{
    // Nothing is said before the API is known to read it.
    if (!g_PlayerMissionApiKnows)
    {
        return;
    }
    // This build plays workshop missions: the API only orders one from a
    // server that says so.
    payload.SetBool("playsWorkshop", GetExtensionFileStatus("rip.ext") == 1);
    JSONObject workshop;
    if (IsRenownPlayerMissionHeld())
    {
        workshop = new JSONObject();
        workshop.SetString("order", g_PlayerMissionOrder);
        workshop.SetString("state", g_PlayerMissionStage == PlayerMissionStage_Ready ? "ready" : "loading");
    }
    else if (g_PlayerMissionDoneUnheard)
    {
        workshop = new JSONObject();
        workshop.SetString("order", g_PlayerMissionDoneOrder);
        workshop.SetString("state", g_PlayerMissionDoneState);
        if (g_PlayerMissionDoneReason[0] != '\0')
        {
            workshop.SetString("reason", g_PlayerMissionDoneReason);
        }
    }
    else
    {
        return;
    }
    payload.Set("workshop", workshop);
    delete workshop;
}
#endif

// A heartbeat was refused (heartbeat.inc). The API can be an older build
// again, which does not know the fields above: the next one leaves them out,
// until an answer names "workshop" again.
void NoteRenownPlayerMissionRefused(int status)
{
    if (status == 400 || status == 403)
    {
        g_PlayerMissionApiKnows = false;
    }
}

// The API has no run for this server (any more).
void NoteRenownPlayerMissionNone(int sequence)
{
    if (sequence > g_PlayerMissionDoneAt)
    {
        g_PlayerMissionDoneUnheard = false;
    }
    if (!IsRenownPlayerMissionHeld() || sequence <= g_PlayerMissionTakenAt)
    {
        return;
    }
    if (g_PlayerMissionStep == PlayerMissionStep_Go || !IsRenownMvmWaveRunning())
    {
        EndRenownPlayerMission("over", "Renown ended the run");
        return;
    }
    g_PlayerMissionEndWanted = true;
}

// Who keeps the order from starting: someone the API did not list. A merc
// Steam has not named yet is checked when it does (private_server.inc).
bool IsRenownPlayerMissionStrangerHere()
{
    char steamId[32];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientConnected(client) || IsFakeClient(client) || IsClientSourceTV(client))
        {
            continue;
        }
        if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
        {
            if (IsClientInGame(client))
            {
                return true;
            }
            continue;
        }
        if (!RenownPrivateServerAdmits(steamId))
        {
            return true;
        }
    }
    return false;
}

void TakeRenownPlayerMissionOrder(const char[] id, const char[] map, const char[] order, int sequence)
{
    if (StrEqual(order, g_PlayerMissionDoneOrder) || (IsRenownPlayerMissionHeld() && StrEqual(order, g_PlayerMissionOrder)))
    {
        return;
    }
    char level[PLATFORM_MAX_PATH], reason[96];
    if (IsRenownPlayerMissionHeld())
    {
        strcopy(reason, sizeof(reason), "another workshop mission is on this server");
    }
    else if (IsRenownAotServerType() || GetExtensionFileStatus("rip.ext") != 1)
    {
        strcopy(reason, sizeof(reason), "this server does not play workshop missions");
    }
    else if (IsRenownMvmWaveRunning())
    {
        strcopy(reason, sizeof(reason), "a wave is being played");
    }
    else if (IsRenownPlayerMissionStrangerHere())
    {
        strcopy(reason, sizeof(reason), "somebody else is on the server");
    }
    else if (!GetRenownLevelName(map, "", level, sizeof(level)))
    {
        strcopy(reason, sizeof(reason), "the map is not on this server");
    }
    if (reason[0] != '\0')
    {
        DoneRenownPlayerMission(order, "failed", reason);
        return;
    }
    // What the mercs here earned so far is kept.
    FlushAllPlayers();
    strcopy(g_PlayerMissionId, sizeof(g_PlayerMissionId), id);
    strcopy(g_PlayerMissionMap, sizeof(g_PlayerMissionMap), map);
    strcopy(g_PlayerMissionOrder, sizeof(g_PlayerMissionOrder), order);
    g_PlayerMissionTakenAt = sequence;
    g_PlayerMissionChanges = 0;
    g_PlayerMissionEndWanted = false;
    g_PlayerMissionStage = PlayerMissionStage_None;
    SetRenownPlayerMissionStep(PlayerMissionStep_Go);
    int humans = CountRenownPlaylistHumans();
    LogMessage("Renown takes workshop mission %s on %s (order %s, %d mercs here)", id, map, order, humans);
    RenownTrace("player_mission_order", "id=%s map=%s order=%s mercs=%d", id, map, order, humans);
    if (humans > 0)
    {
        RenownChatAll("Your {value}Mission workshop{reset} mission starts on %s in %.0f s", map, RENOWN_PLAYER_MISSION_NOTICE);
    }
    ScheduleRenownPlayerMissionChange(humans > 0 ? RENOWN_PLAYER_MISSION_NOTICE : 1.0);
}

void ScheduleRenownPlayerMissionChange(float delay)
{
    g_PlayerMissionSerial++;
    CreateTimer(delay, Timer_RenownPlayerMissionChange, g_PlayerMissionSerial, TIMER_FLAG_NO_MAPCHANGE);
}

// Always a map change, also on the same map: the pause starts with a map, and
// what came before it is saved.
public Action Timer_RenownPlayerMissionChange(Handle timer, any serial)
{
    if (serial != g_PlayerMissionSerial || g_PlayerMissionStep != PlayerMissionStep_Go)
    {
        return Plugin_Stop;
    }
    char level[PLATFORM_MAX_PATH];
    if (IsRenownMvmWaveRunning())
    {
        EndRenownPlayerMission("failed", "a wave is being played");
        return Plugin_Stop;
    }
    if (!GetRenownLevelName(g_PlayerMissionMap, "", level, sizeof(level)))
    {
        EndRenownPlayerMission("failed", "the map is not on this server");
        return Plugin_Stop;
    }
    // A playlist change that was on its way makes room (playlist_rotation.inc).
    g_PlaylistSerial++;
    g_PlaylistRotationStage = Rotation_Idle;
    g_PlaylistPendingMap[0] = '\0';
    g_PlaylistPendingPopfile[0] = '\0';
    g_PlaylistPendingAotSide[0] = '\0';
    g_PlayerMissionChanges++;
    ForceChangeLevel(level, "Renown workshop mission");
    return Plugin_Stop;
}
