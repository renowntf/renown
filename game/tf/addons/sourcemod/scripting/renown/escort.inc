#if defined _RENOWN_ESCORT_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_INCLUDED

// Escort, an Expedition objective in the spirit of Mo.co's researcher escort.
//
//   - Every renown_escort_every waves a Mann Co. Courier joins RED: a fake
//     client with the Civilian model, gold tint and an outline. It appears
//     near the RED spawn and walks a route of about 2,000 to 4,000 units
//     toward the robots' side, over the nav mesh or, on a map without one,
//     over the ground graph (ground_graph.inc).
//   - Like a payload it only walks while a living merc is within
//     RENOWN_ESCORT_FOLLOW_RADIUS, and it holds still between waves.
//   - The drop point pays renown_escort_xp to every merc on RED and counts for
//     "escort-courier" team objective contracts. If the Courier dies the
//     escort fails with no reward and the run goes on: an Expedition is
//     never lost.
//
// The robots attack it on their own because it is a RED player, and Medics
// and dispensers heal it for the same reason. It never fires;
// the Escort playlist's Civilian does (escort_fight.inc).
//
// Whether OnPlayerRunCmd drives a CreateFakeClient bot on current TF2 still
// has to be shown on a live server, so renown_escort_steer picks the driver:
//   cmd       the bot's own user command is written in OnPlayerRunCmd
//   velocity  its velocity is set toward the next waypoint every frame
//   teleport  it is moved along the ground every frame (last resort, it
//             slides without the walking animation)
// Without a nav mesh the standing "Protect the Engineers" objective from
// team_objectives.inc holds the map until the ground graph fits a route and
// a Courier sets off, and again between Couriers.
//
// The Escort playlist runs the same Courier as "the Civilian" from wave 1:
// three legs on a clock, and it cannot die (escort_vip.inc,
// escort_vip_down.inc). The robots come for it and it shoots back
// (escort_fight.inc).

#define RENOWN_ESCORT_NAME "Mann Co. Courier"
#define RENOWN_ESCORT_SOUND_START "player/cyoa_pda_beep8.wav"
#define RENOWN_ESCORT_SOUND_DELIVERED "mvm/mvm_bought_upgrade.wav"
#define RENOWN_ESCORT_SOUND_FAILED "ui/notification_alert.wav"
#define RENOWN_ESCORT_ANNOTATION_ID 74300
#define RENOWN_ESCORT_TICK 0.25
// Seconds after mvm_begin_wave, so Renown's own wave handler has read the
// wave number and the wave announcement has had its moment on screen.
#define RENOWN_ESCORT_START_DELAY 3.0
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
// The Civilian's legs end at least this far from where earlier legs ended.
#define RENOWN_ESCORT_LEG_SPACING 1200.0
#define RENOWN_ESCORT_ROUTE_TRIES 8
#define RENOWN_ESCORT_EXTRA_SAMPLES 48
// A chain of legs (the Civilian's, the raid's points) takes more samples for
// its ends. No plan keeps more than this many spots.
#define RENOWN_ESCORT_CHAIN_SAMPLES 200
#define RENOWN_ESCORT_CHAIN_SPOTS 320
// Where a path search gives up, in RenownEscortPathCost's units: the walked
// length, plus what crouch and jump areas add.
#define RENOWN_ESCORT_SEARCH_COST 9000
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
// The escort running is the Escort playlist's Civilian (escort_vip.inc), not
// the Courier of the Expeditions playlist.
bool g_EscortVip;
// The Courier or Civilian on the objective health bar (objective_hud.inc).
int g_EscortHealthBar;
int g_EscortMaxHealth;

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
    StartRenownGroundCrumbs();
}

// The map plays by the escort rules of the Expeditions playlist: a Courier
// every few waves. A Raid or Escort playlist brings its own objective
// instead. The nav mesh is checked separately.
bool IsRenownEscortWanted()
{
    return g_Mode == Mode_Expedition && g_CvarEscort != null && GetConVarBool(g_CvarEscort) && GetRenownRunObjective() == RenownObjective_None;
}

// The escort that runs is still wanted: the Courier of the Expeditions
// playlist or the Civilian of the Escort playlist.
bool IsRenownEscortStillWanted()
{
    return g_RunActive && (g_EscortVip ? IsRenownVipWanted() : IsRenownEscortWanted());
}

bool IsRenownEscortNavReady()
{
#if defined _navmesh_included
    return LibraryExists("navmesh") && NavMesh_Exists();
#else
    return false;
#endif
}

// The escort replaces the standing Engineers. Without a nav mesh it does so
// only while a Courier is out on a ground graph route; the old objective
// holds the rest of the time.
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
        LogMessage("Renown escort on %s has no nav mesh: the Courier plans over the ground graph, and the standing Protect the Engineers objective holds until a Courier sets off.", g_CurrentMap);
    }
    return g_EscortActive && !g_EscortVip;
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

// The Escort playlist's Civilian first: the files after it read its state.
#include "renown/escort_vip.inc"

#include "renown/escort_fight.inc"

#include "renown/escort_vip_down.inc"

#include "renown/escort_courier.inc"

#include "renown/escort_flow.inc"

#include "renown/escort_run.inc"

#include "renown/escort_tick.inc"

#include "renown/escort_steer.inc"

#include "renown/escort_route.inc"
