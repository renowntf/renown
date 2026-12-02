#if defined _RENOWN_ESCORT_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_INCLUDED

// Escort, an Expedition objective in the spirit of Mo.co's researcher escort.
//
//   - Every renown_escort_every waves a Mann Co. Courier joins RED: a fake
//     client with the Civilian model, gold tint and an outline. It appears
//     near the RED spawn and walks a nav mesh route of about 2,000 to 4,000
//     units toward the robots' side.
//   - Like a payload it only walks while a living merc is within
//     RENOWN_ESCORT_FOLLOW_RADIUS, and it holds still between waves.
//   - The drop point pays renown_escort_xp to every merc on RED and counts for
//     "escort-courier" team objective contracts. If the Courier dies the
//     escort fails with no reward; renown_escort_fail_ends_run makes that a
//     lost run.
//
// The robots attack it on their own because it is a RED player, and Medics
// and dispensers heal it for the same reason. It never fires.
//
// Whether OnPlayerRunCmd drives a CreateFakeClient bot on current TF2 still
// has to be shown on a live server, so renown_escort_steer picks the driver:
//   cmd       the bot's own user command is written in OnPlayerRunCmd
//   velocity  its velocity is set toward the next waypoint every frame
//   teleport  it is moved along the ground every frame (last resort, it
//             slides without the walking animation)
// Without a nav mesh the escort stays off and Expeditions keep the standing
// "Protect the Engineers" objective from team_objectives.inc.

#define RENOWN_ESCORT_NAME "Mann Co. Courier"
#define RENOWN_ESCORT_SOUND_START "player/cyoa_pda_beep8.wav"
#define RENOWN_ESCORT_SOUND_DELIVERED "mvm/mvm_bought_upgrade.wav"
#define RENOWN_ESCORT_SOUND_FAILED "ui/notification_alert.wav"
#define RENOWN_ESCORT_ANNOTATION_ID 74300
#define RENOWN_ESCORT_TICK 0.25
// Seconds after mvm_begin_wave, so Renown's own wave handler has read the
// wave number and the wave announcement has had its moment on screen.
#define RENOWN_ESCORT_START_DELAY 3.0
#define RENOWN_ESCORT_HUD_Y 0.15
#define RENOWN_ESCORT_SPEED 150.0
#define RENOWN_ESCORT_JUMP_SPEED 289.0
#define RENOWN_ESCORT_FOLLOW_RADIUS 500.0
#define RENOWN_ESCORT_WAYPOINT_RADIUS 48.0
#define RENOWN_ESCORT_WAYPOINT_HEIGHT 72.0
#define RENOWN_ESCORT_WAYPOINT_SPACING 24.0
#define RENOWN_ESCORT_PROGRESS_STEP 8.0
#define RENOWN_ESCORT_JUMP_AFTER 1.0
#define RENOWN_ESCORT_TELEPORT_AFTER 4.0
#define RENOWN_ESCORT_MAX_WAYPOINTS 256
#define RENOWN_ESCORT_MAX_AREAS 512
#define RENOWN_ESCORT_MAX_SPAWNS 64
// Route length along the path: the target band, the middle of it, and the
// looser band accepted when nothing on the map fits the target.
#define RENOWN_ESCORT_ROUTE_MIN 2000.0
#define RENOWN_ESCORT_ROUTE_MAX 4000.0
#define RENOWN_ESCORT_ROUTE_IDEAL 3000.0
#define RENOWN_ESCORT_ROUTE_LOOSE_MIN 1200.0
#define RENOWN_ESCORT_ROUTE_LOOSE_MAX 5500.0
// Straight-line distance a drop point candidate may have from the start.
#define RENOWN_ESCORT_STRAIGHT_MIN 900.0
#define RENOWN_ESCORT_STRAIGHT_MAX 3800.0
#define RENOWN_ESCORT_STRAIGHT_IDEAL 2300.0
// The start is outside the RED spawn room, the drop point well clear of the
// robots' spawn.
#define RENOWN_ESCORT_START_CLEARANCE 192.0
#define RENOWN_ESCORT_BLUE_CLEARANCE 800.0
#define RENOWN_ESCORT_ROUTE_TRIES 8
#define RENOWN_ESCORT_EXTRA_SAMPLES 48
#define RENOWN_ESCORT_SEARCH_LENGTH 7000.0
// Highest step up a path may take. A jump clears it when the Courier sticks.
#define RENOWN_ESCORT_MAX_STEP 45.0
#define RENOWN_ESCORT_HEALTH_BASE 600
#define RENOWN_ESCORT_HEALTH_PER_MERC 200
#define RENOWN_ESCORT_HEALTH_MAX 2000
// The Engineer's own max health; the attribute adds the rest.
#define RENOWN_ESCORT_CLASS_HEALTH 125

#define RENOWN_ESCORT_STEER_CMD 0
#define RENOWN_ESCORT_STEER_VELOCITY 1
#define RENOWN_ESCORT_STEER_TELEPORT 2

ConVar g_CvarEscort;
ConVar g_CvarEscortEvery;
ConVar g_CvarEscortXp;
ConVar g_CvarEscortFailEndsRun;
ConVar g_CvarEscortSteer;
Handle g_EscortHud;

// Bumped whenever an escort starts or stops, so a stale timer or frame
// callback of an earlier escort stops at once.
int g_EscortSerial;
bool g_EscortActive;
bool g_EscortReady;
int g_EscortCourierUserId;
bool g_EscortWaveRunning;
bool g_EscortMoving;
bool g_EscortWantMove;
bool g_EscortDriven;
int g_EscortSteerMode;
float g_EscortYaw;
float g_EscortJumpUntil;
float g_EscortNextJumpAt;
float g_EscortProgressAt;
float g_EscortBestDistance;
float g_EscortReadyAt;
int g_EscortCmdCount;
bool g_EscortCmdWarned;
int g_EscortTicks;
float g_EscortTraveled;

float g_EscortWaypoints[RENOWN_ESCORT_MAX_WAYPOINTS][3];
// Path length from the first waypoint to each waypoint.
float g_EscortCumulative[RENOWN_ESCORT_MAX_WAYPOINTS];
int g_EscortWaypointCount;
int g_EscortWaypointIndex;
float g_EscortDropPoint[3];
// A zero velocity, never written.
float g_EscortStill[3];

int g_EscortWavesSince;
int g_EscortCountedWave;
float g_EscortCountedAt;
char g_EscortRunId[64];
bool g_EscortNavWarned;

void CreateRenownEscortConVars()
{
    g_CvarEscort = CreateConVar("renown_escort", "1", "Expeditions: a Courier bot walks a route every few waves and the mercs escort it", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarEscortEvery = CreateConVar("renown_escort_every", "3", "Waves between two Courier escorts", FCVAR_NOTIFY, true, 1.0, true, 50.0);
    g_CvarEscortXp = CreateConVar("renown_escort_xp", "250", "XP for every merc on RED when the Courier reaches the drop point", FCVAR_NOTIFY, true, 0.0, true, 100000.0);
    g_CvarEscortFailEndsRun = CreateConVar("renown_escort_fail_ends_run", "0", "1: losing the Courier ends the Expedition run as a loss", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarEscortSteer = CreateConVar("renown_escort_steer", "cmd", "How the Courier is driven: cmd (OnPlayerRunCmd), velocity (set every frame) or teleport (moved along the ground every frame)", FCVAR_NOTIFY);
    g_EscortHud = CreateHudSynchronizer();
    // Renown's contract hooks already listen to these events. A second hook
    // keeps the escort out of the shared event router.
    HookEventEx("mvm_begin_wave", Event_RenownEscortWaveBegin, EventHookMode_Post);
    HookEventEx("mvm_wave_complete", Event_RenownEscortWaveComplete, EventHookMode_Post);
    HookEventEx("mvm_wave_failed", Event_RenownEscortWaveFailed, EventHookMode_Post);
    HookEventEx("player_death", Event_RenownEscortPlayerDeath, EventHookMode_Post);
    RegAdminCmd("sm_renown_escort", CommandRenownEscort, ADMFLAG_GENERIC, "Start a Courier escort now, or sm_renown_escort stop to call it off");
}

void RenownEscortMapStart()
{
    PrecacheSound(RENOWN_ESCORT_SOUND_START, true);
    PrecacheSound(RENOWN_ESCORT_SOUND_DELIVERED, true);
    PrecacheSound(RENOWN_ESCORT_SOUND_FAILED, true);
    // The map change took the Courier, its timers and its frame callback.
    g_EscortSerial++;
    g_EscortActive = false;
    g_EscortReady = false;
    g_EscortCourierUserId = 0;
    g_EscortWavesSince = 0;
    g_EscortCountedWave = 0;
    g_EscortCountedAt = 0.0;
    g_EscortRunId[0] = '\0';
    g_EscortNavWarned = false;
}

// The map plays by the escort rules. The nav mesh is checked separately.
bool IsRenownEscortWanted()
{
    return g_Mode == Mode_Expedition && g_CvarEscort != null && GetConVarBool(g_CvarEscort);
}

bool IsRenownEscortNavReady()
{
#if defined _navmesh_included
    return LibraryExists("navmesh") && NavMesh_Exists();
#else
    return false;
#endif
}

// The escort replaces the standing Engineers. Without a nav mesh there is no
// route, so the old objective stays.
bool IsRenownEscortEnabled()
{
    if (!IsRenownEscortWanted())
    {
        return false;
    }
    if (IsRenownEscortNavReady())
    {
        return true;
    }
    if (!g_EscortNavWarned)
    {
        g_EscortNavWarned = true;
        LogMessage("Renown escort needs the SourcePawn navmesh plugin and a nav mesh for %s. Expeditions keep the standing Protect the Engineers objective here.", g_CurrentMap);
    }
    return false;
}

int GetRenownEscortCourier()
{
    if (!g_EscortActive || g_EscortCourierUserId == 0)
    {
        return 0;
    }
    int client = GetClientOfUserId(g_EscortCourierUserId);
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return 0;
    }
    return client;
}

bool IsRenownEscortCourierAlive()
{
    int courier = GetRenownEscortCourier();
    return courier != 0 && g_EscortReady && IsPlayerAlive(courier);
}

int ReadRenownEscortSteerMode()
{
    char value[16];
    GetConVarString(g_CvarEscortSteer, value, sizeof(value));
    TrimString(value);
    if (StrEqual(value, "velocity", false))
    {
        return RENOWN_ESCORT_STEER_VELOCITY;
    }
    if (StrEqual(value, "teleport", false))
    {
        return RENOWN_ESCORT_STEER_TELEPORT;
    }
    return RENOWN_ESCORT_STEER_CMD;
}

// A new run starts counting waves from zero.
void SyncRenownEscortRun()
{
    if (StrEqual(g_EscortRunId, g_RunId))
    {
        return;
    }
    strcopy(g_EscortRunId, sizeof(g_EscortRunId), g_RunId);
    g_EscortWavesSince = 0;
    g_EscortCountedWave = 0;
    g_EscortCountedAt = 0.0;
}

// ---- Wave flow ---------------------------------------------------------------

public void Event_RenownEscortWaveBegin(Event event, const char[] name, bool dontBroadcast)
{
    if (IsRenownEscortWanted())
    {
        CreateTimer(RENOWN_ESCORT_START_DELAY, Timer_RenownEscortWaveBegin, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownEscortWaveBegin(Handle timer)
{
    OnRenownEscortWaveStarted();
    return Plugin_Stop;
}

void OnRenownEscortWaveStarted()
{
    if (!g_RunActive || !IsRenownEscortEnabled())
    {
        return;
    }
    SyncRenownEscortRun();
    // TF2 can announce one wave twice. It counts once.
    float now = GetGameTime();
    if (g_Wave == g_EscortCountedWave && now >= g_EscortCountedAt && now - g_EscortCountedAt < 30.0)
    {
        return;
    }
    g_EscortCountedWave = g_Wave;
    g_EscortCountedAt = now;
    g_EscortWavesSince++;
    if (g_EscortActive)
    {
        // A Courier that waited out the break sets off again.
        g_EscortWaveRunning = true;
        if (IsRenownEscortCourierAlive())
        {
            RenownChatAll("The {value}Courier{reset} is back on the road. Stay close to keep it moving.");
        }
        return;
    }
    if (g_EscortWavesSince < GetConVarInt(g_CvarEscortEvery))
    {
        return;
    }
    // The Teleporter has this wave. The Courier comes with the next one.
    if (IsRenownExtractionOpen())
    {
        return;
    }
    if (StartRenownEscort())
    {
        g_EscortWavesSince = 0;
    }
}

public void Event_RenownEscortWaveComplete(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_EscortActive || !g_EscortWaveRunning)
    {
        return;
    }
    g_EscortWaveRunning = false;
    g_EscortMoving = false;
    int courier = GetRenownEscortCourier();
    if (courier != 0 && IsPlayerAlive(courier))
    {
        // A RED player who is not ready must never hold up the next wave.
        FakeClientCommand(courier, "tournament_player_readystate 1");
        RenownChatAll("Wave clear. The {value}Courier{reset} waits here and sets off again with the next wave.");
    }
}

public void Event_RenownEscortWaveFailed(Event event, const char[] name, bool dontBroadcast)
{
    // The wave was lost: the Courier leaves quietly with it.
    StopRenownEscort(true);
}

public void Event_RenownEscortPlayerDeath(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_EscortActive)
    {
        return;
    }
    int victim = GetClientOfUserId(event.GetInt("userid"));
    if (victim < 1 || victim != GetRenownEscortCourier())
    {
        return;
    }
    if (!g_RunActive || !IsRenownEscortWanted())
    {
        StopRenownEscort(true);
        return;
    }
    FailRenownEscort();
}

// ---- Start and stop ------------------------------------------------------------

// False when no route was found or the Courier could not join. Also the
// entry point for other modes later: it only needs a running wave.
bool StartRenownEscort()
{
    if (g_EscortActive)
    {
        return false;
    }
    if (!PlanRenownEscortRoute())
    {
        LogError("Renown escort found no route on %s; it tries again next wave", g_CurrentMap);
        return false;
    }
    int bot = CreateFakeClient(RENOWN_ESCORT_NAME);
    if (bot <= 0 || bot > MaxClients)
    {
        LogError("Renown escort could not add the Courier bot on %s", g_CurrentMap);
        return false;
    }
    g_EscortSerial++;
    int serial = g_EscortSerial;
    g_EscortActive = true;
    g_EscortReady = false;
    g_EscortCourierUserId = GetClientUserId(bot);
    g_EscortWaveRunning = true;
    g_EscortMoving = false;
    g_EscortWantMove = false;
    g_EscortDriven = false;
    g_EscortSteerMode = ReadRenownEscortSteerMode();
    g_EscortJumpUntil = 0.0;
    g_EscortNextJumpAt = 0.0;
    g_EscortCmdCount = 0;
    g_EscortCmdWarned = false;
    g_EscortTicks = 0;
    g_EscortTraveled = 0.0;
    g_EscortWaypointIndex = 1;
    g_EscortBestDistance = 1000000.0;

    g_DefenderBot[bot] = true;
    ChangeClientTeam(bot, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(bot, TFClass_Engineer, false, true);
    TF2_RespawnPlayer(bot);
    CreateTimer(0.1, Timer_RenownEscortSetup, serial, TIMER_FLAG_NO_MAPCHANGE);
    CreateTimer(RENOWN_ESCORT_TICK, Timer_RenownEscortTick, serial, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    RequestFrame(Frame_RenownEscort, serial);

    EmitSoundToAll(RENOWN_ESCORT_SOUND_START);
    RenownChatAll("A {value}Mann Co. Courier{reset} is heading for the drop point. It only walks while a merc is close by. Keep it alive.");
    ShowRenownAnnouncement("ESCORT\nGet the Courier to the drop point\nStay close to keep it moving");
    LogMessage("Renown escort started on %s: %d waypoints, %.0f units", g_CurrentMap, g_EscortWaypointCount, g_EscortCumulative[g_EscortWaypointCount - 1]);
    return true;
}

public Action Timer_RenownEscortSetup(Handle timer, any serial)
{
    if (serial != g_EscortSerial)
    {
        return Plugin_Stop;
    }
    int courier = GetRenownEscortCourier();
    if (courier == 0)
    {
        StopRenownEscort(true);
        return Plugin_Stop;
    }
    if (!IsPlayerAlive(courier))
    {
        TF2_RespawnPlayer(courier);
    }
    SetEntityModel(courier, RENOWN_CIVILIAN_MODEL);
    SetRenownEscortHealth(courier);
    SetEntityRenderColor(courier, 219, 164, 65, 255);
    if (HasEntProp(courier, Prop_Send, "m_bGlowEnabled"))
    {
        SetEntProp(courier, Prop_Send, "m_bGlowEnabled", 1);
    }
    float angles[3];
    angles[1] = GetRenownEscortYaw(g_EscortWaypoints[0], g_EscortWaypoints[1]);
    float origin[3];
    origin[0] = g_EscortWaypoints[0][0];
    origin[1] = g_EscortWaypoints[0][1];
    origin[2] = g_EscortWaypoints[0][2];
    TeleportEntity(courier, origin, angles, g_EscortStill);
    g_EscortYaw = angles[1];
    float now = GetGameTime();
    g_EscortReady = true;
    g_EscortReadyAt = now;
    g_EscortProgressAt = now;
    ShowRenownEscortMarkers();
    return Plugin_Stop;
}

// A merc on RED the Courier walks for. A test build (spcomp
// RENOWN_ESCORT_TEST=1) also counts RED bots other than the Courier, so the
// escort can be run on a local server without players.
bool IsRenownEscortMerc(int client)
{
#if defined RENOWN_ESCORT_TEST
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red) && client != GetRenownEscortCourier();
#else
    return IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red);
#endif
}

int CountRenownEscortMercs()
{
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownEscortMerc(client))
        {
            mercs++;
        }
    }
    return mercs;
}

void SetRenownEscortHealth(int courier)
{
    int health = RENOWN_ESCORT_HEALTH_BASE + RENOWN_ESCORT_HEALTH_PER_MERC * CountRenownEscortMercs();
    if (health > RENOWN_ESCORT_HEALTH_MAX)
    {
        health = RENOWN_ESCORT_HEALTH_MAX;
    }
    // Raises TF2's own max health, so Medics and dispensers heal the Courier
    // all the way up instead of to the Engineer's 125, and the health above
    // 125 does not drain away like overheal (about 4 HP a second, seen on the
    // local test server).
    bool raised = false;
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        TF2Attrib_SetByName(courier, "max health additive bonus", float(health - RENOWN_ESCORT_CLASS_HEALTH));
        TF2Attrib_ClearCache(courier);
        raised = true;
    }
#endif
    if (!raised)
    {
        // Without tf2attributes, TF2's own VScript sets the same attribute.
        char code[128];
        FormatEx(code, sizeof(code), "self.AddCustomAttribute(\"max health additive bonus\", %d, -1)", health - RENOWN_ESCORT_CLASS_HEALTH);
        SetVariantString(code);
        AcceptEntityInput(courier, "RunScriptCode");
    }
    if (HasEntProp(courier, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(courier, Prop_Data, "m_iMaxHealth", health);
    }
    SetEntityHealth(courier, health);
}

// Takes the Courier, its markers and its HUD line away without a word.
// deferKick leaves the kick to the next frame, for a Courier that is being
// killed right now.
void StopRenownEscort(bool deferKick = false)
{
    if (!g_EscortActive)
    {
        return;
    }
    int courier = GetRenownEscortCourier();
    g_EscortSerial++;
    g_EscortActive = false;
    g_EscortReady = false;
    g_EscortMoving = false;
    g_EscortWantMove = false;
    g_EscortCourierUserId = 0;
    HideRenownEscortMarkers();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            ClearSyncHud(client, g_EscortHud);
        }
    }
    if (courier == 0 || !IsFakeClient(courier))
    {
        return;
    }
    if (deferKick)
    {
        RequestFrame(Frame_KickRenownEscortCourier, GetClientUserId(courier));
        return;
    }
    KickClient(courier, "Renown escort ended");
}

public void Frame_KickRenownEscortCourier(any userId)
{
    int courier = GetClientOfUserId(userId);
    if (courier >= 1 && courier <= MaxClients && IsClientInGame(courier) && IsFakeClient(courier))
    {
        KickClient(courier, "Renown escort ended");
    }
}

// The Courier made it: every merc on RED is paid.
void CompleteRenownEscort(int courier)
{
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    int xp = ApplyRenownPlaylistXpMultiplier(GetConVarInt(g_CvarEscortXp));
    StopRenownEscort(true);
    SpawnRenownExtractionFlash(origin);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || !g_StateLoaded[client])
        {
            continue;
        }
        if (xp > 0)
        {
            GrantRenownXp(client, xp);
            SavePlayerState(client);
        }
        RenownPlayClientSound(client, RENOWN_ESCORT_SOUND_DELIVERED);
    }
    AdvanceTeamObjectiveContracts("escort-courier", 1);
    char announcement[160];
    if (xp > 0)
    {
        RenownChatAll("{value}The Courier reached the drop point.{reset} Every merc earns {value}+%d XP{reset}.", xp);
        FormatEx(announcement, sizeof(announcement), "ESCORT COMPLETE\nThe Courier reached the drop point\n+%d XP for every merc", xp);
    }
    else
    {
        RenownChatAll("{value}The Courier reached the drop point.{reset}");
        strcopy(announcement, sizeof(announcement), "ESCORT COMPLETE\nThe Courier reached the drop point");
    }
    ShowRenownAnnouncement(announcement);
    LogMessage("Renown escort completed on %s", g_CurrentMap);
}

void FailRenownEscort()
{
    StopRenownEscort(true);
    EmitSoundToAll(RENOWN_ESCORT_SOUND_FAILED);
    RenownChatAll("{error}The Courier is down. Escort failed.{reset} No reward this time.");
    if (GetConVarBool(g_CvarEscortFailEndsRun))
    {
        ShowRenownAnnouncement("ESCORT FAILED\nThe Courier is down. Escort failed.\nThe run is over");
        RenownChatAll("{error}On this server losing the Courier ends the run.");
        CreateTimer(3.0, Timer_RenownEscortEndRun, _, TIMER_FLAG_NO_MAPCHANGE);
    }
    else
    {
        ShowRenownAnnouncement("ESCORT FAILED\nThe Courier is down. Escort failed.\nThe run goes on");
    }
    LogMessage("Renown escort failed on %s", g_CurrentMap);
}

// renown_escort_fail_ends_run: in MvM the robots win the round, so the run
// ends through the same wave-lost path as a deployed bomb.
public Action Timer_RenownEscortEndRun(Handle timer)
{
    if (!g_RunActive || g_Mode != Mode_Expedition)
    {
        return Plugin_Stop;
    }
    if (IsRenownMvmRuntime())
    {
        int roundWin = CreateEntityByName("game_round_win");
        if (roundWin != -1)
        {
            DispatchKeyValue(roundWin, "TeamNum", "3");
            DispatchKeyValue(roundWin, "force_map_reset", "1");
            if (DispatchSpawn(roundWin))
            {
                SetVariantInt(view_as<int>(TFTeam_Blue));
                AcceptEntityInput(roundWin, "SetTeam");
                AcceptEntityInput(roundWin, "RoundWin");
                CreateTimer(1.0, Timer_RemoveEntity, EntIndexToEntRef(roundWin), TIMER_FLAG_NO_MAPCHANGE);
                return Plugin_Stop;
            }
            if (IsValidEntity(roundWin))
            {
                AcceptEntityInput(roundWin, "Kill");
            }
        }
    }
    FinishRenownRun(false);
    OnRenownPlaylistRunEnded();
    return Plugin_Stop;
}

public Action CommandRenownEscort(int client, int args)
{
    char argument[16];
    if (args >= 1)
    {
        GetCmdArg(1, argument, sizeof(argument));
    }
    if (StrEqual(argument, "stop", false))
    {
        if (!g_EscortActive)
        {
            RenownReply(client, "No escort is running.");
            return Plugin_Handled;
        }
        StopRenownEscort();
        RenownReply(client, "The escort was called off.");
        return Plugin_Handled;
    }
    if (g_EscortActive)
    {
        RenownReply(client, "An escort is already running. Use sm_renown_escort stop first.");
        return Plugin_Handled;
    }
    if (!g_RunActive || !IsRenownEscortWanted())
    {
        RenownReply(client, "{error}The escort needs a running Expedition with renown_escort 1.");
        return Plugin_Handled;
    }
    if (!IsRenownEscortNavReady())
    {
        RenownReply(client, "{error}The escort needs the navmesh plugin and a nav mesh for this map.");
        return Plugin_Handled;
    }
    if (!StartRenownEscort())
    {
        RenownReply(client, "{error}No route was found on this map. The server log has the details.");
        return Plugin_Handled;
    }
    RenownReply(client, "Escort started: %d waypoints, %.0f units, steering %s.", g_EscortWaypointCount, g_EscortCumulative[g_EscortWaypointCount - 1], g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY ? "velocity" : (g_EscortSteerMode == RENOWN_ESCORT_STEER_TELEPORT ? "teleport" : "cmd"));
    return Plugin_Handled;
}

// ---- Every RENOWN_ESCORT_TICK seconds --------------------------------------------

public Action Timer_RenownEscortTick(Handle timer, any serial)
{
    if (serial != g_EscortSerial || !g_EscortActive)
    {
        return Plugin_Stop;
    }
    if (!g_RunActive || !IsRenownEscortWanted())
    {
        // The run ended or the escort was switched off.
        StopRenownEscort();
        return Plugin_Stop;
    }
    int courier = GetRenownEscortCourier();
    if (courier == 0)
    {
        LogError("Renown escort: the Courier left the server on %s; the escort is called off", g_CurrentMap);
        StopRenownEscort();
        return Plugin_Stop;
    }
    if (!g_EscortReady)
    {
        return Plugin_Continue;
    }
    g_EscortSteerMode = ReadRenownEscortSteerMode();
    bool alive = IsPlayerAlive(courier);
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    g_EscortMoving = alive && g_EscortWaveRunning && IsRenownEscortMercNear(origin);
    g_EscortTicks++;
    // The drop point marker lives 11 seconds and is sent again every 10, so it
    // also reaches mercs who joined or respawned since.
    if (g_EscortTicks % 40 == 0)
    {
        ShowRenownEscortMarkers();
    }
    CheckRenownEscortSteering();
    ShowRenownEscortHud(courier, alive);
    return Plugin_Continue;
}

bool IsRenownEscortMercNear(const float origin[3])
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownEscortMerc(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        if (GetVectorDistance(position, origin) <= RENOWN_ESCORT_FOLLOW_RADIUS)
        {
            return true;
        }
    }
    return false;
}

// Tells the server log when "cmd" steering is not reaching the bot, so the
// operator knows to switch renown_escort_steer.
void CheckRenownEscortSteering()
{
    if (g_EscortSteerMode != RENOWN_ESCORT_STEER_CMD || g_EscortCmdWarned || g_EscortCmdCount > 0 || GetGameTime() - g_EscortReadyAt < 3.0)
    {
        return;
    }
    g_EscortCmdWarned = true;
    LogError("Renown escort: OnPlayerRunCmd never ran for the Courier, so renown_escort_steer cmd cannot move it. Try renown_escort_steer velocity or teleport.");
}

int GetRenownEscortPercent()
{
    if (g_EscortWaypointCount < 2)
    {
        return 0;
    }
    float total = g_EscortCumulative[g_EscortWaypointCount - 1];
    if (total <= 0.0)
    {
        return 0;
    }
    int percent = RoundToFloor(g_EscortTraveled * 100.0 / total);
    if (percent < 0)
    {
        return 0;
    }
    return percent > 99 ? 99 : percent;
}

// One line under the run timer, in the Courier's gold. It has its own HUD
// channel, so it never pushes the XP and contract hints aside.
void ShowRenownEscortHud(int courier, bool alive)
{
    char state[32];
    if (!alive)
    {
        strcopy(state, sizeof(state), "down");
    }
    else if (!g_EscortWaveRunning)
    {
        strcopy(state, sizeof(state), "waiting for the next wave");
    }
    else if (g_EscortMoving)
    {
        strcopy(state, sizeof(state), "moving");
    }
    else
    {
        strcopy(state, sizeof(state), "waiting for mercs");
    }
    int health = alive ? GetClientHealth(courier) : 0;
    int percent = GetRenownEscortPercent();
    SetHudTextParams(-1.0, RENOWN_ESCORT_HUD_Y, RENOWN_ESCORT_TICK + 0.35, 219, 164, 65, 255, 0, 0.0, 0.0, 0.0);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red))
        {
            ShowSyncHudText(client, g_EscortHud, "Courier %d%% · %d HP · %s", percent, health, state);
        }
    }
}

// TF2's training annotation at the drop point, one per merc, with the
// distance, visible through walls.
void ShowRenownEscortMarkers()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        Event annotation = CreateEvent("show_annotation", true);
        if (annotation == null)
        {
            return;
        }
        annotation.SetFloat("worldPosX", g_EscortDropPoint[0]);
        annotation.SetFloat("worldPosY", g_EscortDropPoint[1]);
        annotation.SetFloat("worldPosZ", g_EscortDropPoint[2] + 72.0);
        annotation.SetInt("id", RENOWN_ESCORT_ANNOTATION_ID + client);
        annotation.SetString("text", "Drop point");
        annotation.SetFloat("lifetime", 11.0);
        annotation.SetInt("visibilityBitfield", -1);
        annotation.SetBool("show_distance", true);
        annotation.SetBool("show_effect", false);
        annotation.SetString("play_sound", "misc/null.wav");
        annotation.FireToClient(client);
        annotation.Cancel();
    }
}

void HideRenownEscortMarkers()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || IsFakeClient(client))
        {
            continue;
        }
        Event annotation = CreateEvent("hide_annotation", true);
        if (annotation == null)
        {
            return;
        }
        annotation.SetInt("id", RENOWN_ESCORT_ANNOTATION_ID + client);
        annotation.FireToClient(client);
        annotation.Cancel();
    }
}

// ---- Every frame: steering -------------------------------------------------------

public void Frame_RenownEscort(any serial)
{
    if (serial != g_EscortSerial || !g_EscortActive)
    {
        return;
    }
    StepRenownEscort();
    // Arriving stops the escort, and with it this loop.
    if (serial == g_EscortSerial && g_EscortActive)
    {
        RequestFrame(Frame_RenownEscort, serial);
    }
}

float GetRenownEscortYaw(const float from[3], const float to[3])
{
    return RadToDeg(ArcTangent2(to[1] - from[1], to[0] - from[0]));
}

float GetRenownEscortFlatDistance(const float a[3], const float b[3])
{
    float dx = a[0] - b[0];
    float dy = a[1] - b[1];
    return SquareRoot(dx * dx + dy * dy);
}

bool IsRenownEscortAtWaypoint(const float origin[3], int index)
{
    return GetRenownEscortFlatDistance(origin, g_EscortWaypoints[index]) <= RENOWN_ESCORT_WAYPOINT_RADIUS && FloatAbs(origin[2] - g_EscortWaypoints[index][2]) <= RENOWN_ESCORT_WAYPOINT_HEIGHT;
}

// How far along the route the Courier is. It only goes up, so the HUD never
// jitters back while it rounds a corner.
void UpdateRenownEscortTraveled(const float origin[3])
{
    int index = g_EscortWaypointIndex;
    if (index >= g_EscortWaypointCount)
    {
        g_EscortTraveled = g_EscortCumulative[g_EscortWaypointCount - 1];
        return;
    }
    float traveled = g_EscortCumulative[index] - GetRenownEscortFlatDistance(origin, g_EscortWaypoints[index]);
    if (traveled > g_EscortTraveled)
    {
        g_EscortTraveled = traveled;
    }
}

void StepRenownEscort()
{
    g_EscortWantMove = false;
    int courier = GetRenownEscortCourier();
    if (courier == 0 || !g_EscortReady || !IsPlayerAlive(courier))
    {
        return;
    }
    float now = GetGameTime();
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    while (g_EscortWaypointIndex < g_EscortWaypointCount && IsRenownEscortAtWaypoint(origin, g_EscortWaypointIndex))
    {
        g_EscortWaypointIndex++;
        g_EscortBestDistance = 1000000.0;
        g_EscortProgressAt = now;
    }
    UpdateRenownEscortTraveled(origin);
    if (g_EscortWaypointIndex >= g_EscortWaypointCount)
    {
        CompleteRenownEscort(courier);
        return;
    }
    if (!g_EscortMoving)
    {
        // Waiting for mercs is not being stuck.
        g_EscortProgressAt = now;
        g_EscortBestDistance = 1000000.0;
        if (g_EscortDriven && g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY)
        {
            float velocity[3];
            GetEntPropVector(courier, Prop_Data, "m_vecAbsVelocity", velocity);
            velocity[0] = 0.0;
            velocity[1] = 0.0;
            TeleportEntity(courier, NULL_VECTOR, NULL_VECTOR, velocity);
        }
        g_EscortDriven = false;
        return;
    }

    int index = g_EscortWaypointIndex;
    float distance = GetRenownEscortFlatDistance(origin, g_EscortWaypoints[index]);
    g_EscortYaw = GetRenownEscortYaw(origin, g_EscortWaypoints[index]);
    if (distance < g_EscortBestDistance - RENOWN_ESCORT_PROGRESS_STEP)
    {
        g_EscortBestDistance = distance;
        g_EscortProgressAt = now;
    }
    float stuck = now - g_EscortProgressAt;
    if (stuck >= RENOWN_ESCORT_TELEPORT_AFTER)
    {
        TeleportRenownEscortToWaypoint(courier, index);
        g_EscortProgressAt = now;
        g_EscortBestDistance = 1000000.0;
        return;
    }
    bool jumpNow = false;
    if (stuck >= RENOWN_ESCORT_JUMP_AFTER && now >= g_EscortNextJumpAt)
    {
        jumpNow = true;
        g_EscortJumpUntil = now + 0.2;
        g_EscortNextJumpAt = now + RENOWN_ESCORT_JUMP_AFTER;
    }
    g_EscortWantMove = true;
    g_EscortDriven = true;
    if (g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY)
    {
        DriveRenownEscortVelocity(courier, jumpNow);
    }
    else if (g_EscortSteerMode == RENOWN_ESCORT_STEER_TELEPORT)
    {
        DriveRenownEscortTeleport(courier, origin);
    }
    // RENOWN_ESCORT_STEER_CMD: OnPlayerRunCmd reads g_EscortWantMove and
    // g_EscortYaw.
}

void DriveRenownEscortVelocity(int courier, bool jumpNow)
{
    float velocity[3];
    GetEntPropVector(courier, Prop_Data, "m_vecAbsVelocity", velocity);
    float yaw = DegToRad(g_EscortYaw);
    velocity[0] = Cosine(yaw) * RENOWN_ESCORT_SPEED;
    velocity[1] = Sine(yaw) * RENOWN_ESCORT_SPEED;
    if (jumpNow && (GetEntityFlags(courier) & FL_ONGROUND) != 0)
    {
        velocity[2] = RENOWN_ESCORT_JUMP_SPEED;
    }
    float angles[3];
    angles[1] = g_EscortYaw;
    TeleportEntity(courier, NULL_VECTOR, angles, velocity);
}

// The last resort: one frame's worth of walking, put down on the ground.
void DriveRenownEscortTeleport(int courier, const float origin[3])
{
    float yaw = DegToRad(g_EscortYaw);
    float step = RENOWN_ESCORT_SPEED * GetTickInterval();
    float next[3];
    next[0] = origin[0] + Cosine(yaw) * step;
    next[1] = origin[1] + Sine(yaw) * step;
    next[2] = origin[2];
    float top[3];
    top[0] = next[0];
    top[1] = next[1];
    top[2] = next[2] + 18.0;
    float bottom[3];
    bottom[0] = next[0];
    bottom[1] = next[1];
    bottom[2] = next[2] - 64.0;
    float mins[3] = { -24.0, -24.0, 0.0 };
    float maxs[3] = { 24.0, 24.0, 82.0 };
    Handle trace = TR_TraceHullFilterEx(top, bottom, mins, maxs, MASK_PLAYERSOLID, RenownEscortTraceFilter, courier);
    bool blocked = TR_StartSolid(trace);
    if (!blocked && TR_DidHit(trace))
    {
        TR_GetEndPosition(next, trace);
    }
    delete trace;
    if (blocked)
    {
        // A wall: the stuck timer hops it to the waypoint.
        return;
    }
    float angles[3];
    angles[1] = g_EscortYaw;
    TeleportEntity(courier, next, angles, g_EscortStill);
}

// Players never block the Courier's own traces; teammates do not collide.
public bool RenownEscortTraceFilter(int entity, int contentsMask, any data)
{
    return entity != data && (entity < 1 || entity > MaxClients);
}

void TeleportRenownEscortToWaypoint(int courier, int index)
{
    float target[3];
    target[0] = g_EscortWaypoints[index][0];
    target[1] = g_EscortWaypoints[index][1];
    target[2] = g_EscortWaypoints[index][2];
    float safe[3];
    if (!FindRenownSafeSpawnCandidate(target, safe, courier, 1.0))
    {
        safe[0] = target[0];
        safe[1] = target[1];
        safe[2] = target[2] + 16.0;
    }
    float angles[3];
    angles[1] = g_EscortYaw;
    TeleportEntity(courier, safe, angles, g_EscortStill);
}

public Action OnPlayerRunCmd(int client, int &buttons, int &impulse, float vel[3], float angles[3], int &weapon, int &subtype, int &cmdnum, int &tickcount, int &seed, int mouse[2])
{
    if (!g_EscortActive || client != GetRenownEscortCourier())
    {
        return Plugin_Continue;
    }
    g_EscortCmdCount++;
    if (g_EscortSteerMode != RENOWN_ESCORT_STEER_CMD)
    {
        return Plugin_Continue;
    }
    // The Courier never fires: only walking and jumping go through.
    buttons = 0;
    impulse = 0;
    vel[0] = 0.0;
    vel[1] = 0.0;
    vel[2] = 0.0;
    if (g_EscortWantMove)
    {
        buttons |= IN_FORWARD;
        if (GetGameTime() < g_EscortJumpUntil)
        {
            buttons |= IN_JUMP;
        }
        vel[0] = RENOWN_ESCORT_SPEED;
        angles[0] = 0.0;
        angles[1] = g_EscortYaw;
        angles[2] = 0.0;
    }
    return Plugin_Changed;
}

// ---- Route --------------------------------------------------------------------

// The two ends and the path between them, into g_EscortWaypoints. The start
// is the checked ground spot nearest a RED spawn but outside the spawn room;
// the drop point is a checked ground spot about RENOWN_ESCORT_ROUTE_IDEAL
// units of path away, as far toward the robots' spawn as the length allows.
bool PlanRenownEscortRoute()
{
#if defined _navmesh_included
    if (!IsRenownEscortNavReady())
    {
        return false;
    }
    ArrayList spots = CollectRenownEscortSpots();
    float start[3];
    bool planned = FindRenownEscortStart(spots, start) && FindRenownEscortDestination(spots, start);
    delete spots;
    return planned;
#else
    return false;
#endif
}

#if defined _navmesh_included

// A route being tried. The one that is kept is copied into g_EscortWaypoints.
float g_EscortScratch[RENOWN_ESCORT_MAX_WAYPOINTS][3];
int g_EscortScratchCount;
float g_EscortScratchLength;

// Known-good ground spots: the persisted spawn cache, topped up with fresh
// nav samples on a map that has few yet.
ArrayList CollectRenownEscortSpots()
{
    ArrayList spots = new ArrayList(3);
    float spot[3];
    if (g_RenownSpawnLocations != null)
    {
        for (int index = 0; index < g_RenownSpawnLocations.Length; index++)
        {
            GetRenownSpawnLocation(index, spot);
            spots.PushArray(spot, 3);
        }
    }
    for (int sample = 0; sample < RENOWN_ESCORT_EXTRA_SAMPLES && spots.Length < 64; sample++)
    {
        if (FindRandomRenownNavSpawnOrigin(spot, -1, 1.0))
        {
            spots.PushArray(spot, 3);
        }
    }
    return spots;
}

int GetRenownSpawnPointTeam(int entity)
{
    int team = 0;
    if (HasEntProp(entity, Prop_Data, "m_iInitialTeamNum"))
    {
        team = GetEntProp(entity, Prop_Data, "m_iInitialTeamNum");
    }
    if (team == 0 && HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        team = GetEntProp(entity, Prop_Send, "m_iTeamNum");
    }
    return team;
}

int CollectRenownEscortTeamSpawns(int team, float origins[RENOWN_ESCORT_MAX_SPAWNS][3])
{
    int count = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1 && count < RENOWN_ESCORT_MAX_SPAWNS)
    {
        if (GetRenownSpawnPointTeam(entity) != team)
        {
            continue;
        }
        if (GetRenownSpawnEntityOrigin(entity, origins[count]))
        {
            count++;
        }
    }
    return count;
}

float GetRenownEscortNearestSpawn(const float origin[3], float spawns[RENOWN_ESCORT_MAX_SPAWNS][3], int count)
{
    float nearest = -1.0;
    for (int index = 0; index < count; index++)
    {
        float distance = GetVectorDistance(origin, spawns[index]);
        if (nearest < 0.0 || distance < nearest)
        {
            nearest = distance;
        }
    }
    return nearest;
}

bool GetRenownEscortMercCenter(float center[3])
{
    int count = 0;
    center[0] = 0.0;
    center[1] = 0.0;
    center[2] = 0.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownEscortMerc(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        AddVectors(center, position, center);
        count++;
    }
    if (count == 0)
    {
        return false;
    }
    ScaleVector(center, 1.0 / float(count));
    return true;
}

bool FindRenownEscortStart(ArrayList spots, float start[3])
{
    float reds[RENOWN_ESCORT_MAX_SPAWNS][3];
    int redCount = CollectRenownEscortTeamSpawns(view_as<int>(TFTeam_Red), reds);
    float anchor[3];
    if (redCount > 0)
    {
        int pick = GetRandomInt(0, redCount - 1);
        anchor[0] = reds[pick][0];
        anchor[1] = reds[pick][1];
        anchor[2] = reds[pick][2];
    }
    else if (!GetRenownEscortMercCenter(anchor))
    {
        LogError("Renown escort found no RED spawn and no merc on %s", g_CurrentMap);
        return false;
    }
    for (int attempt = 0; attempt < 8; attempt++)
    {
        int best = -1;
        float bestDistance = 0.0;
        float spot[3];
        for (int index = 0; index < spots.Length; index++)
        {
            spots.GetArray(index, spot, 3);
            float distance = GetVectorDistance(spot, anchor);
            if (distance < RENOWN_ESCORT_START_CLEARANCE)
            {
                continue;
            }
            if (best == -1 || distance < bestDistance)
            {
                best = index;
                bestDistance = distance;
            }
        }
        if (best == -1)
        {
            break;
        }
        spots.GetArray(best, spot, 3);
        spots.Erase(best);
        if (FindRenownSafeSpawnCandidate(spot, start, -1, 1.0) && NavMesh_GetNearestArea(start, false, 300.0) != INVALID_NAV_AREA)
        {
            return true;
        }
    }
    LogError("Renown escort found no free ground near the RED spawn on %s", g_CurrentMap);
    return false;
}

bool FindRenownEscortDestination(ArrayList spots, const float start[3])
{
    float blues[RENOWN_ESCORT_MAX_SPAWNS][3];
    int blueCount = CollectRenownEscortTeamSpawns(view_as<int>(TFTeam_Blue), blues);
    float startBlue = blueCount > 0 ? GetRenownEscortNearestSpawn(start, blues, blueCount) : 0.0;

    // The best few candidates by how far they lead toward the robots and how
    // well their distance fits, with a little chance mixed in so the route
    // changes from escort to escort.
    int picks[RENOWN_ESCORT_ROUTE_TRIES];
    float scores[RENOWN_ESCORT_ROUTE_TRIES];
    int pickCount = 0;
    float spot[3];
    for (int index = 0; index < spots.Length; index++)
    {
        spots.GetArray(index, spot, 3);
        float straight = GetVectorDistance(spot, start);
        if (straight < RENOWN_ESCORT_STRAIGHT_MIN || straight > RENOWN_ESCORT_STRAIGHT_MAX)
        {
            continue;
        }
        // Paths wind, so a walk of the ideal length is a shorter straight
        // line. Spots near that straight distance score best.
        float score = GetRandomFloat(0.0, 400.0) - FloatAbs(straight - RENOWN_ESCORT_STRAIGHT_IDEAL) * 0.5;
        if (blueCount > 0)
        {
            float spotBlue = GetRenownEscortNearestSpawn(spot, blues, blueCount);
            if (spotBlue < RENOWN_ESCORT_BLUE_CLEARANCE)
            {
                continue;
            }
            score += startBlue - spotBlue;
        }
        int slot = pickCount;
        while (slot > 0 && scores[slot - 1] < score)
        {
            if (slot < RENOWN_ESCORT_ROUTE_TRIES)
            {
                picks[slot] = picks[slot - 1];
                scores[slot] = scores[slot - 1];
            }
            slot--;
        }
        if (slot < RENOWN_ESCORT_ROUTE_TRIES)
        {
            picks[slot] = index;
            scores[slot] = score;
            if (pickCount < RENOWN_ESCORT_ROUTE_TRIES)
            {
                pickCount++;
            }
        }
    }

    bool found = false;
    float bestDiff = 0.0;
    for (int pick = 0; pick < pickCount; pick++)
    {
        spots.GetArray(picks[pick], spot, 3);
        float goal[3];
        if (!FindRenownSafeSpawnCandidate(spot, goal, -1, 1.0))
        {
            continue;
        }
        float length;
        if (!BuildRenownEscortPath(start, goal, length))
        {
            continue;
        }
        if (length >= RENOWN_ESCORT_ROUTE_MIN && length <= RENOWN_ESCORT_ROUTE_MAX)
        {
            KeepRenownEscortScratchRoute(goal);
            return true;
        }
        float diff = FloatAbs(length - RENOWN_ESCORT_ROUTE_IDEAL);
        if (length >= RENOWN_ESCORT_ROUTE_LOOSE_MIN && length <= RENOWN_ESCORT_ROUTE_LOOSE_MAX && (!found || diff < bestDiff))
        {
            found = true;
            bestDiff = diff;
            KeepRenownEscortScratchRoute(goal);
        }
    }
    if (!found)
    {
        LogError("Renown escort found no drop point %.0f to %.0f units of path from the start on %s (%d candidates tried)", RENOWN_ESCORT_ROUTE_LOOSE_MIN, RENOWN_ESCORT_ROUTE_LOOSE_MAX, g_CurrentMap, pickCount);
    }
    return found;
}

void KeepRenownEscortScratchRoute(const float goal[3])
{
    g_EscortWaypointCount = g_EscortScratchCount;
    float length = 0.0;
    for (int index = 0; index < g_EscortScratchCount; index++)
    {
        g_EscortWaypoints[index][0] = g_EscortScratch[index][0];
        g_EscortWaypoints[index][1] = g_EscortScratch[index][1];
        g_EscortWaypoints[index][2] = g_EscortScratch[index][2];
        if (index > 0)
        {
            length += GetVectorDistance(g_EscortScratch[index - 1], g_EscortScratch[index]);
        }
        g_EscortCumulative[index] = length;
    }
    g_EscortDropPoint[0] = goal[0];
    g_EscortDropPoint[1] = goal[1];
    g_EscortDropPoint[2] = goal[2];
}

// False when the route has more waypoints than fit.
bool AddRenownEscortScratchPoint(const float point[3], bool last = false)
{
    if (g_EscortScratchCount > 0 && GetVectorDistance(g_EscortScratch[g_EscortScratchCount - 1], point) < RENOWN_ESCORT_WAYPOINT_SPACING)
    {
        if (!last || g_EscortScratchCount < 2)
        {
            // Too close to the one before to be worth a waypoint.
            return true;
        }
        // The drop point replaces the waypoint right next to it.
        int previous = g_EscortScratchCount - 1;
        g_EscortScratchLength -= GetVectorDistance(g_EscortScratch[previous - 1], g_EscortScratch[previous]);
        g_EscortScratchCount--;
    }
    if (g_EscortScratchCount >= RENOWN_ESCORT_MAX_WAYPOINTS)
    {
        return false;
    }
    if (g_EscortScratchCount > 0)
    {
        g_EscortScratchLength += GetVectorDistance(g_EscortScratch[g_EscortScratchCount - 1], point);
    }
    g_EscortScratch[g_EscortScratchCount][0] = point[0];
    g_EscortScratch[g_EscortScratchCount][1] = point[1];
    g_EscortScratch[g_EscortScratchCount][2] = point[2];
    g_EscortScratchCount++;
    return true;
}

// A* over the nav mesh, then one waypoint where the path crosses into each
// next area. The line between two crossings stays inside one area, so it
// never cuts through a wall.
bool BuildRenownEscortPath(const float start[3], const float goal[3], float &length)
{
    length = 0.0;
    CNavArea startArea = NavMesh_GetNearestArea(start, false, 300.0);
    CNavArea goalArea = NavMesh_GetNearestArea(goal, false, 300.0);
    if (startArea == INVALID_NAV_AREA || goalArea == INVALID_NAV_AREA || startArea == goalArea)
    {
        return false;
    }
    CNavArea closest = INVALID_NAV_AREA;
    if (!NavMesh_BuildPath(startArea, goalArea, goal, RenownEscortPathCost, 0, closest, RENOWN_ESCORT_SEARCH_LENGTH, RENOWN_ESCORT_MAX_STEP))
    {
        return false;
    }
    int chain[RENOWN_ESCORT_MAX_AREAS];
    int count = 0;
    CNavArea area = goalArea;
    while (count < RENOWN_ESCORT_MAX_AREAS)
    {
        chain[count++] = area.Index;
        if (area == startArea)
        {
            break;
        }
        area = area.Parent;
        if (area == INVALID_NAV_AREA)
        {
            return false;
        }
    }
    if (chain[count - 1] != startArea.Index)
    {
        return false;
    }

    g_EscortScratchCount = 0;
    g_EscortScratchLength = 0.0;
    AddRenownEscortScratchPoint(start);
    for (int step = count - 1; step > 0; step--)
    {
        CNavArea from = CNavArea(chain[step]);
        CNavArea to = CNavArea(chain[step - 1]);
        int how = to.ParentHow;
        float point[3];
        if (how >= 0 && how < NAV_DIR_COUNT)
        {
            from.ComputeClosestPointInPortal(to, how, g_EscortScratch[g_EscortScratchCount - 1], point);
            point[2] = to.GetZFromXAndY(point[0], point[1]);
        }
        else
        {
            to.GetCenter(point);
        }
        if (!AddRenownEscortScratchPoint(point))
        {
            return false;
        }
    }
    if (!AddRenownEscortScratchPoint(goal, true) || g_EscortScratchCount < 2)
    {
        return false;
    }
    length = g_EscortScratchLength;
    return true;
}

// The library's shortest-path cost, without ladders and spawn rooms: the
// Courier cannot climb, and RED spawn doors or the robots' spawn are no road.
// TF2 marks spawn rooms at runtime, so the flags are only there when the nav
// file carries them; the drop point keeps its distance from the robots'
// spawn either way.
public int RenownEscortPathCost(CNavArea area, CNavArea from, CNavLadder ladder, any data)
{
    if (from == INVALID_NAV_AREA)
    {
        return 0;
    }
    if (ladder != INVALID_NAV_LADDER)
    {
        return -1;
    }
    if (view_as<CTFNavArea>(area).AttributeFlags & (TF_NAV_SPAWN_ROOM_RED | TF_NAV_SPAWN_ROOM_BLUE))
    {
        return -1;
    }
    float areaCenter[3];
    float fromCenter[3];
    area.GetCenter(areaCenter);
    from.GetCenter(fromCenter);
    int distance = RoundFloat(GetVectorDistance(areaCenter, fromCenter));
    int cost = distance + from.CostSoFar;
    int attributes = area.Attributes;
    if (attributes & NAV_MESH_CROUCH)
    {
        cost += 20;
    }
    if (attributes & NAV_MESH_JUMP)
    {
        cost += 5 * distance;
    }
    return cost;
}

#endif
