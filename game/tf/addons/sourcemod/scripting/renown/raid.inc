#if defined _RENOWN_RAID_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_INCLUDED

// Raid, the Raid playlist's objective, in the spirit of TF2 MvM's Raid mode.
//
//   - When wave 1 starts, renown_raid_points control points (5, A to E) are
//     planned on the nav mesh with the Courier's route planner: A about 900
//     to 1,600 units of walking from the RED spawn, each next one as far
//     again from the one before, on toward the robots' spawn. A map with room
//     for fewer gets fewer, at least 3. A map without a nav mesh plans them
//     over the ground graph (ground_graph.inc). With room for less, the
//     fallback places them by straight line over the known ground
//     (raid_fallback.inc), so every raid has a point to capture (#100).
//   - The points are TF2's own control points with their holograms, shown
//     on the HUD as on a control point map, and TF2 runs the capture
//     (raid_cp.inc, #99). A map with control points of its own keeps the
//     plugin's capture below.
//   - Only the next point is live: an outline on its base and TF2's training
//     annotation ("Point B · capture", with the distance) to everyone,
//     through walls; the plugin's capture also draws a ring on its radius.
//   - Capturing it takes renown_raid_capture_seconds with one living merc
//     inside renown_raid_radius, faster with more by TF2's own capture rate
//     rule. A living robot on it holds the progress; robots alone on it push
//     it back (TF2's points); an empty point drains in
//     renown_raid_decay_seconds.
//   - Every point pays renown_raid_point_xp and fires the team objective
//     "raid-point"; the last pays renown_raid_clear_xp more, fires
//     "raid-clear" and wins the run. When renown_raid_seconds run out first,
//     the raid fails and the wave starts again (mission_end.inc).

#define RENOWN_RAID_MAX_POINTS 8
#define RENOWN_RAID_MIN_POINTS 3
#define RENOWN_RAID_TICK 0.25
// The objective health bar shows the robots' hold on the map: full at the
// start, a share less for every point captured.
#define RENOWN_RAID_HOLD_NAME "The robots' hold"
#define RENOWN_RAID_HOLD_PER_POINT 100
// How far above or below the point a merc may stand and still count.
#define RENOWN_RAID_HEIGHT 100.0
#define RENOWN_RAID_ANNOTATION_ID 76000
#define RENOWN_RAID_TARGETNAME "renown_raid_point"
#define RENOWN_RAID_MODEL "models/props_gameplay/cap_point_base.mdl"
#define RENOWN_RAID_BEAM "materials/sprites/laserbeam.vmt"
#define RENOWN_RAID_HALO "materials/sprites/halo01.vmt"
#define RENOWN_RAID_SOUND_START "vo/announcer_attack_controlpoints.mp3"
#define RENOWN_RAID_SOUND_CAPTURED "ui/scored.wav"
#define RENOWN_RAID_SOUND_ANNOUNCER "vo/announcer_we_captured_control.mp3"
// The raid's orange, TF2's Strange quality (#CF6A32).
#define RENOWN_RAID_GLOW_COLOR "207 106 50 255"
// The walk between two points, and what is accepted when nothing fits.
#define RENOWN_RAID_WALK_MIN 900.0
#define RENOWN_RAID_WALK_MAX 1600.0
#define RENOWN_RAID_WALK_IDEAL 1250.0
#define RENOWN_RAID_WALK_LOOSE_MIN 800.0
#define RENOWN_RAID_WALK_LOOSE_MAX 1800.0
#define RENOWN_RAID_STRAIGHT_MIN 450.0
#define RENOWN_RAID_STRAIGHT_MAX 1600.0
#define RENOWN_RAID_STRAIGHT_IDEAL 1000.0
// A point keeps this far from the start and from every earlier point.
#define RENOWN_RAID_SPACING 700.0
// TF2's capture rate: n players capture sum(1/k) for k = 1..n times as fast,
// counted up to this many.
#define RENOWN_RAID_RATE_PLAYERS 4

ConVar g_CvarRaidSeconds;
ConVar g_CvarRaidPoints;
ConVar g_CvarRaidCaptureSeconds;
ConVar g_CvarRaidRadius;
ConVar g_CvarRaidPointXp;
ConVar g_CvarRaidClearXp;
Handle g_RaidHud;

// Bumped whenever a raid starts or stops, so a stale tick stops at once.
int g_RaidSerial;
bool g_RaidActive;
float g_RaidStart[3];
float g_RaidPoints[RENOWN_RAID_MAX_POINTS][3];
float g_RaidWalk[RENOWN_RAID_MAX_POINTS];
int g_RaidPointCount;
// The live point, from 0, and how far its capture is, 0 to 1.
int g_RaidCurrent;
float g_RaidProgress;
// The robots' hold on the objective health bar (objective_hud.inc).
int g_RaidHealthBar;
int g_RaidTicks;
// True while the raid runs on TF2's own control points (raid_cp.inc).
bool g_RaidReal;
int g_RaidProp = INVALID_ENT_REFERENCE;
int g_RaidGlow = INVALID_ENT_REFERENCE;
int g_RaidBeamSprite;
int g_RaidHaloSprite;

void CreateRenownRaidConVars()
{
    g_CvarRaidSeconds = CreateConVar("renown_raid_seconds", "600", "Raid playlist: seconds on the clock to capture every point", FCVAR_NOTIFY, true, 10.0, true, 7200.0);
    g_CvarRaidPoints = CreateConVar("renown_raid_points", "5", "Raid playlist: control points to capture (fewer when the map has no room)", FCVAR_NOTIFY, true, float(RENOWN_RAID_MIN_POINTS), true, float(RENOWN_RAID_MAX_POINTS));
    g_CvarRaidCaptureSeconds = CreateConVar("renown_raid_capture_seconds", "40", "Raid playlist: seconds one merc alone needs to capture a point (more mercs go faster)", FCVAR_NOTIFY, true, 1.0, true, 300.0);
    g_CvarRaidRadius = CreateConVar("renown_raid_radius", "160", "Raid playlist: capture radius of a point in units", FCVAR_NOTIFY, true, 48.0, true, 1000.0);
    g_CvarRaidPointXp = CreateConVar("renown_raid_point_xp", "100", "Raid playlist: XP for every merc on RED for each captured point", FCVAR_NOTIFY, true, 0.0, true, 100000.0);
    g_CvarRaidClearXp = CreateConVar("renown_raid_clear_xp", "500", "Raid playlist: XP for every merc on RED when every point is captured", FCVAR_NOTIFY, true, 0.0, true, 100000.0);
    CreateRenownRaidCpConVars();
    g_RaidHud = CreateHudSynchronizer();
    RegAdminCmd("sm_renown_raid", CommandRenownRaid, ADMFLAG_GENERIC, "Start a raid now, or sm_renown_raid stop to call it off");
}

void RenownRaidMapStart()
{
    PrecacheModel(RENOWN_RAID_MODEL, true);
    g_RaidBeamSprite = PrecacheModel(RENOWN_RAID_BEAM, true);
    g_RaidHaloSprite = PrecacheModel(RENOWN_RAID_HALO, true);
    PrecacheSound(RENOWN_RAID_SOUND_START, true);
    PrecacheSound(RENOWN_RAID_SOUND_CAPTURED, true);
    PrecacheSound(RENOWN_RAID_SOUND_ANNOUNCER, true);
    // The map change took the point, its entities and the tick.
    g_RaidSerial++;
    g_RaidActive = false;
    g_RaidPointCount = 0;
    g_RaidProp = INVALID_ENT_REFERENCE;
    g_RaidGlow = INVALID_ENT_REFERENCE;
    RenownRaidCpMapStart();
}

bool IsRenownRaidActive()
{
    return g_RaidActive;
}

// "A" for the first point, "B" for the second...
void GetRenownRaidPointName(int index, char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "%c", 'A' + index);
}

// Plans the points and makes the first one live. Without room for 3 the
// fallback places what fits (raid_fallback.inc). False only when not even
// one point fits: the raid waits for ground, and on a map with neither a
// RED spawn nor a merc it is off (HoldRenownObjective).
bool StartRenownRaid()
{
    if (g_RaidActive || GetRenownRunObjective() != RenownObjective_Raid)
    {
        return false;
    }
    int wanted = GetConVarInt(g_CvarRaidPoints);
    float started = GetEngineTime();
    if (!PlanRenownRaidRoute(wanted) || g_RaidPointCount < RENOWN_RAID_MIN_POINTS)
    {
        bool lastTry = !ShouldRenownObjectiveWait(g_RenownObjectiveWaits + 1, IsRenownEscortNavReady());
        if (PlanRenownRaidFallback(wanted, lastTry) == 0)
        {
            HoldRenownObjective(RenownObjective_Raid, "no free ground for a control point");
            return false;
        }
    }
    ClearRenownObjectiveHold();
    LogRenownRaidPlan(wanted, GetEngineTime() - started);
    g_RaidSerial++;
    g_RaidActive = true;
    g_RaidCurrent = 0;
    g_RaidProgress = 0.0;
    g_RaidTicks = 0;
    StartRenownObjectiveClock(GetConVarInt(g_CvarRaidSeconds));
    g_RaidReal = CanRenownRaidUseRealPoints() && BuildRenownRaidControlPoints();
    ShowRenownRaidPoint();
    ClearObjectiveHealth(g_RaidHealthBar);
    g_RaidHealthBar = RegisterObjectiveHealth(RENOWN_RAID_HOLD_NAME, ObjectiveHealth_Destroy, g_RaidPointCount * RENOWN_RAID_HOLD_PER_POINT);
    CreateTimer(RENOWN_RAID_TICK, Timer_RenownRaidTick, g_RaidSerial, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    AnnounceRenownRaidStart();
    RenownTrace("raid_start", "points=%d", g_RaidPointCount);
    return true;
}

void LogRenownRaidPlan(int wanted, float seconds)
{
    LogMessage("Renown raid planned %d of %d points on %s in %.2f s, from %.0f %.0f %.0f beside the RED spawn", g_RaidPointCount, wanted, g_CurrentMap, seconds, g_RaidStart[0], g_RaidStart[1], g_RaidStart[2]);
    char name[4];
    for (int index = 0; index < g_RaidPointCount; index++)
    {
        GetRenownRaidPointName(index, name, sizeof(name));
        LogMessage("Renown raid point %s: %.0f %.0f %.0f, %.0f units of walking from %s", name, g_RaidPoints[index][0], g_RaidPoints[index][1], g_RaidPoints[index][2], g_RaidWalk[index], index == 0 ? "the RED spawn" : "the point before");
    }
    if (g_RaidPointCount < wanted)
    {
        LogMessage("Renown raid on %s has %d points instead of %d: the map has no room for more", g_CurrentMap, g_RaidPointCount, wanted);
    }
}

void AnnounceRenownRaidStart()
{
    int seconds = GetConVarInt(g_CvarRaidSeconds);
    EmitSoundToAll(RENOWN_RAID_SOUND_START);
    RenownChatAll("Capture {value}%d{reset} points in order before %d:%02d", g_RaidPointCount, seconds / 60, seconds % 60);
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "RAID\nCapture %d points in order\n%d:%02d on the clock", g_RaidPointCount, seconds / 60, seconds % 60);
    ShowRenownAnnouncement(announcement);
}

// Takes the live point, its markers, the HUD line and the clock away
// without a word.
void StopRenownRaid()
{
    if (!g_RaidActive)
    {
        return;
    }
    g_RaidSerial++;
    g_RaidActive = false;
    RemoveRenownRaidPoint();
    RemoveRenownRaidControlPoints();
    g_RaidReal = false;
    ClearRenownObjectiveHud(g_RaidHud);
    ClearObjectiveHealth(g_RaidHealthBar);
    g_RaidHealthBar = 0;
    StopRenownObjectiveClock();
}

public Action CommandRenownRaid(int client, int args)
{
    char argument[16];
    if (args >= 1)
    {
        GetCmdArg(1, argument, sizeof(argument));
    }
    if (StrEqual(argument, "stop", false))
    {
        if (!g_RaidActive)
        {
            RenownReply(client, "No raid is running");
            return Plugin_Handled;
        }
        StopRenownRaid();
        LogAction(client, -1, "\"%L\" called off the raid", client);
        RenownReply(client, "Raid called off");
        return Plugin_Handled;
    }
    if (g_RaidActive)
    {
        RenownReply(client, "{error}Already running{reset}, {cmd}sm_renown_raid stop{reset} first");
        return Plugin_Handled;
    }
    if (!g_RunActive || GetRenownRunObjective() != RenownObjective_Raid)
    {
        RenownReply(client, "{error}Needs an Expedition on the Raid objective");
        return Plugin_Handled;
    }
    if (!StartRenownRaid())
    {
        RenownReply(client, "{error}No raid fits this map{reset}, see server log");
        return Plugin_Handled;
    }
    LogAction(client, -1, "\"%L\" started a raid", client);
    RenownReply(client, "Raid started: {value}%d{reset} points", g_RaidPointCount);
    return Plugin_Handled;
}

#include "renown/raid_points.inc"

#include "renown/raid_fallback.inc"

#include "renown/raid_cp.inc"

#include "renown/raid_capture.inc"

#include "renown/raid_hud.inc"

// The live radar's goals of the Raid, Escort and extraction (radar_goals.inc):
// after all three modes.
#include "renown/radar_goals.inc"
