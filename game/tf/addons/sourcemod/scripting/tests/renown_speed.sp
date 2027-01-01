// The speed measurement (renowntf/renown#1182). Test servers only, never
// shipped: tools/plugin-test.ts --live speed, or plugin-check.yml check=speed.
//
// One Expedition on the map that is up, with 6, 10, 32 and again 6 stand-in
// mercs and 22 robots that never run out. For each number of mercs it prints:
//   RESULT    the game server's own work in each tick (the processor time of its
//             main thread, sleep not counted): middle, slowest 5 %, slowest 1 %,
//             worst, and how many ticks were over the 15 ms a 66-tick server has
//   CALM      the same of the ticks in which no robot came: making one is the
//             game's own work and takes the longest ticks with any number of mercs
//   NET       the user messages (HUD texts, chat, sounds) a merc gets, in number
//             and bytes, and SourceTV's recording in bytes per second
//   PROFILE   SourceMod's profiler: the time of every plugin callback
//   BENCH     pieces of work that come seldom, timed one by one (from 32 mercs on)
// The second time with 6 mercs says how much the machine drifted in between.
//
// The measured renown.smx is the live code, built with RENOWN_SPEED_TEST=1: a
// stand-in counts as a person in it (renown/speed_stand_ins.inc). Everything
// that plays the stand-ins is here, so that the profiler keeps it apart.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <sdkhooks>
#include <tf2>
#include <tf2_stocks>
#include <profiler>

#define TAG "[RENOWN TEST] speed live:"
#define MERC_NAME "Renown Test Merc"
#define LIVE_NAME "sm_renown_test_speed"
// More than the kills of the whole measurement, so the first batch never ends.
#define ROSTER_ROBOTS 2000
#define FULL_ROBOTS 20
// Seconds: a stage's warm-up, at least and at most, and its three windows.
#define WARM_LEAST 20
#define WARM_MOST 90
#define TIMING_SECONDS 30
#define MESSAGE_SECONDS 30
#define PROFILE_SECONDS 20
#define MAX_TICKS 4096
#define TICK_MS 15.0
// An interval between two ticks over this is a tick that came late.
#define LATE_MS 16.5
#define MAX_MESSAGES 128
#define MAX_SPOTS 64
#define BACKSTOP 1140.0
// Ticks between two hits of a merc, and between two kills.
#define HIT_TICKS 33
#define KILL_TICKS 132

enum Step
{
    Step_Off = 0,
    Step_Join,
    Step_Wave,
    Step_Warm,
    Step_Timing,
    Step_Messages,
    Step_Profile,
    Step_Dump,
    Step_Done
}

int g_Stages[] = { 6, 10, 32, 6 };
// Scout, Soldier, Pyro, Demoman, Heavy, Sniper.
int g_Classes[] = { 1, 3, 7, 4, 6, 2 };

Step g_Step;
int g_Stage;
int g_Seconds;
int g_Failed;
int g_Restarts;
bool g_Started;

bool g_Merc[MAXPLAYERS + 1];
int g_MercNumber;
float g_Yaw[MAXPLAYERS + 1];
float g_MercFrom[MAXPLAYERS + 1][3];
int g_MercsMoved;
int g_HookedRobot[MAXPLAYERS + 1];
int g_Command;
int g_HitTurn;
bool g_Hitting;
Handle g_ProcessCommands;

float g_Spots[MAX_SPOTS][3];
int g_SpotCount;
int g_SpotNext;

bool g_Timing;
int g_Ticks;
int g_Work[MAX_TICKS];
int g_CalmTicks;
int g_CalmWork[MAX_TICKS];
bool g_RobotCame;
int g_LateTicks;
float g_WorstGap;
int g_CpuBefore;
float g_RobotSum;
int g_RobotSamples;
Profiler g_Clock;

UserMsg g_Messages[MAX_MESSAGES];
int g_MessageHooks;
int g_MessageCount[MAX_MESSAGES];
int g_MessageBytes[MAX_MESSAGES];
int g_TvBytes;

public void OnPluginStart()
{
    char live[64];
    GetCommandLineParam("-renown_test_live", live, sizeof(live), "");
    if (!StrEqual(live, LIVE_NAME))
    {
        return;
    }
    g_Clock = new Profiler();
    HookEvent("player_spawn", OnPlayerSpawn);
    StartPrepSDKCall(SDKCall_Player);
    PrepSDKCall_SetSignature(SDKLibrary_Server, "@_ZN11CBasePlayer15ProcessUsercmdsEP8CUserCmdiiib", 0);
    // The commands, as the bytes of a CUserCmd.
    PrepSDKCall_AddParameter(SDKType_String, SDKPass_Pointer);
    PrepSDKCall_AddParameter(SDKType_PlainOldData, SDKPass_Plain);
    PrepSDKCall_AddParameter(SDKType_PlainOldData, SDKPass_Plain);
    PrepSDKCall_AddParameter(SDKType_PlainOldData, SDKPass_Plain);
    PrepSDKCall_AddParameter(SDKType_Bool, SDKPass_Plain);
    g_ProcessCommands = EndPrepSDKCall();
    // Late enough for every plugin and config to be up.
    CreateTimer(5.0, Timer_Begin);
    CreateTimer(BACKSTOP, Timer_Quit);
}

// The map is loaded once more, now as an Expedition.
public Action Timer_Begin(Handle timer)
{
    PrintToServer("[RENOWN TEST] START live %s", LIVE_NAME);
    PrintToServer("[RENOWN TEST] server guard: sv_lan %d, sv_voiceenable %d, sv_allowupload %d",
        FindConVar("sv_lan").IntValue, FindConVar("sv_voiceenable").IntValue, FindConVar("sv_allowupload").IntValue);
    Check("the stand-ins can send commands as a player does", g_ProcessCommands != null);
    Check("the processor time can be read", ReadCpu() >= 0);
    NoteReadCost();
    ConVar mode = FindConVar("renown_mode");
    if (mode == null)
    {
        Check("Renown is loaded", false);
        Finish();
        return Plugin_Stop;
    }
    mode.AddChangeHook(OnModeChanged);
    mode.SetString("expedition");
    g_Started = true;
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    ForceChangeLevel(map, "the speed measurement starts");
    return Plugin_Stop;
}

// renown.cfg sets its own mode on every map start, just before Renown reads it.
public void OnModeChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (!StrEqual(newValue, "expedition"))
    {
        convar.SetString("expedition");
    }
}

public void OnMapStart()
{
    if (!g_Started || g_Step == Step_Done)
    {
        return;
    }
    if (g_Step != Step_Off)
    {
        Note("the map started again in step %d of stage %d", g_Step, g_Stage);
        g_Restarts++;
    }
    StopWindow();
    g_SpotCount = 0;
    g_SpotNext = 0;
    GoTo(Step_Join);
    CreateTimer(1.0, Timer_Second, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

public void OnClientDisconnect_Post(int client)
{
    g_HookedRobot[client] = 0;
    if (g_Merc[client])
    {
        g_Merc[client] = false;
        CallRenown("RenownSpeed_ForgetMerc", "", client);
    }
}

// ---- The steps --------------------------------------------------------------

public Action Timer_Second(Handle timer)
{
    g_Seconds++;
    KeepFight();
    int robots = CountRobots(true);
    if (g_Step > Step_Warm && g_Step < Step_Done && GameRules_GetRoundState() != RoundState_RoundRunning)
    {
        Note("the round stopped (state %d) in step %d of stage %d: the stage starts again", GameRules_GetRoundState(), g_Step, g_Stage);
        StopWindow();
        g_Restarts++;
        GoTo(Step_Wave);
    }
    if (g_Restarts > 4)
    {
        Check("the fight goes on for the whole measurement", false);
        return Finish();
    }
    switch (g_Step)
    {
        case Step_Join:
        {
            if (g_Seconds < 10)
            {
                return Plugin_Continue;
            }
            ServerCommand("mp_idledealmethod 0; mp_timelimit 0; renown_afk_kick_expedition 0; renown_demos 1");
            FillMercs(g_Stages[g_Stage], MaxClients);
            CallRenown("RenownSpeed_LoadRoster", "", ROSTER_ROBOTS);
            GoTo(Step_Wave);
        }
        case Step_Wave:
        {
            return TickWaveStart(robots);
        }
        case Step_Warm:
        {
            // A few join each second: 22 at once would be one long tick.
            if (!FillMercs(g_Stages[g_Stage], 4))
            {
                g_Seconds = 0;
            }
            bool late = g_Seconds >= WARM_MOST;
            if (g_Seconds < WARM_LEAST || (robots < FULL_ROBOTS && !late))
            {
                return Plugin_Continue;
            }
            PlaceMercs();
            Note("stage %d: %d mercs and %d robots after %d s", g_Stage, CountMercs(), robots, g_Seconds);
            StartTiming();
            GoTo(Step_Timing);
        }
        case Step_Timing:
        {
            if (g_Seconds < TIMING_SECONDS)
            {
                return Plugin_Continue;
            }
            ReportTiming();
            PlaceMercs();
            StartMessages();
            GoTo(Step_Messages);
        }
        case Step_Messages:
        {
            if (g_Seconds < MESSAGE_SECONDS)
            {
                return Plugin_Continue;
            }
            ReportMessages();
            PlaceMercs();
            ServerCommand("vprof_reset");
            ServerCommand("sm prof start vprof");
            GoTo(Step_Profile);
        }
        case Step_Profile:
        {
            if (g_Seconds < PROFILE_SECONDS)
            {
                return Plugin_Continue;
            }
            ServerCommand("sm prof stop");
            GoTo(Step_Dump);
        }
        case Step_Dump:
        {
            PrintToServer("%s PROFILE mercs=%d seconds=%d", TAG, CountMercs(), PROFILE_SECONDS);
            ServerCommand("sm prof dump vprof");
            ServerCommand("echo \"%s PROFILE end\"", TAG);
            if (g_Stage >= 2)
            {
                CallRenown("RenownSpeed_Bench", "", 50);
            }
            g_Stage++;
            if (g_Stage >= sizeof(g_Stages))
            {
                CreateTimer(2.0, Timer_Finish);
                GoTo(Step_Done);
                return Plugin_Stop;
            }
            FillMercs(g_Stages[g_Stage], 0);
            GoTo(Step_Warm);
        }
    }
    return Plugin_Continue;
}

Action TickWaveStart(int robots)
{
    if (GameRules_GetRoundState() == RoundState_RoundRunning && robots > 0)
    {
        char popfile[PLATFORM_MAX_PATH];
        int objective = FindEntityByClassname(-1, "tf_objective_resource");
        if (objective != -1)
        {
            GetEntPropString(objective, Prop_Send, "m_iszMvMPopfileName", popfile, sizeof(popfile));
        }
        Note("the wave runs after %d s, mission %s", g_Seconds, popfile);
        Check("the Expedition runs the Full Roster", StrContains(popfile, "renown_roster") != -1);
        GoTo(Step_Warm);
        return Plugin_Continue;
    }
    if (g_Seconds % 5 == 0)
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            if (g_Merc[client])
            {
                FakeClientCommand(client, "tournament_player_readystate 1");
            }
        }
    }
    if (g_Seconds == 60)
    {
        Note("no wave after 60 s (round state %d): the start is forced", GameRules_GetRoundState());
        GameRules_SetPropFloat("m_flRestartRoundTime", GetGameTime());
    }
    if (g_Seconds >= 150)
    {
        Check("the wave starts", false);
        return Finish();
    }
    return Plugin_Continue;
}

void GoTo(Step step)
{
    g_Step = step;
    g_Seconds = 0;
}

void StopWindow()
{
    g_Timing = false;
    UnhookMessages();
    if (g_Step == Step_Profile)
    {
        ServerCommand("sm prof stop");
    }
}

public Action Timer_Finish(Handle timer)
{
    Finish();
    return Plugin_Stop;
}

Action Finish()
{
    g_Step = Step_Done;
    PrintToServer("%s DONE failed=%d", TAG, g_Failed);
    CreateTimer(1.0, Timer_Quit);
    return Plugin_Stop;
}

public Action Timer_Quit(Handle timer)
{
    ServerCommand("quit");
    return Plugin_Stop;
}

void Note(const char[] format, any ...)
{
    char text[256];
    VFormat(text, sizeof(text), format, 2);
    PrintToServer("%s NOTE %s", TAG, text);
}

void Check(const char[] check, bool passed)
{
    PrintToServer("%s %s %s", TAG, passed ? "PASS" : "FAIL", check);
    g_Failed += passed ? 0 : 1;
}

#include "renown_speed_fight.inc"
#include "renown_speed_numbers.inc"
