// Attack on Teufort self-test. Test servers only, never shipped.
//
// Runs every AOT map and every wave without players and prints one line per
// check, so AOT can be confirmed without playing:
//   [AOT TEST] PASS ctf_2fort mvm-mode: ...
//   [AOT TEST] FAIL koth_viaduct spawn-point spawnbot_giant: none on the map
//   [AOT TEST] PASS ctf_2fort wave 3/6: 41 robots (4 giants), 41 killed, 38s
//
// Static checks per map: MvM mode on, mission file read by the game, every
// robot spawn point ("Where") the mission names exists, mission sounds and
// class icons exist, MvM game sounds resolve, robot models exist and are
// precached, RED spawns, intel and capture zones.
// Wave checks: a stand-in RED merc readies up, robots must spawn, look like
// robots, leave their spawn, and the wave must end once they are killed.
//
// Commands (server console or RCON):
//   sm_aottest_start [maps]   run the suite; maps is a comma list, default
//                             aot_selftest_maps
//   sm_aottest_check          static checks on the current map only
//   sm_aottest_stop           stop the suite
//   sm_aottest_summary        print the results so far
// Results also go to addons/sourcemod/logs/aot_selftest.log.
//
// Needs sv_cheats 1 for tf_mvm_jump_to_wave; the suite sets it.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <sdkhooks>
#include <tf2>
#include <tf2_stocks>
// AOT's mission file helpers (stocks only; the self-test does not need aot.smx's natives).
#include <aot_popfiles>
#undef REQUIRE_PLUGIN
#include <aot>
#define REQUIRE_PLUGIN
// Each wave's spawn schedule (tools/wave-pars.ts), for the stuck-wave limit.
#include "renown/wave_pars.generated.inc"

#define TAG "[AOT TEST]"
#define POPFILE_CONFIG "configs/aot/popfiles.cfg"

enum TestState
{
    State_Idle,
    State_Static,
    State_PreWave,
    State_Wave,
    State_Between,
    State_Done
}

public Plugin myinfo =
{
    name = "Renown AOT self-test",
    author = "Renown",
    description = "Runs every AOT map and wave and prints the results",
    version = "1.0.0",
    url = "https://renown.tf"
};

ConVar g_CvarMaps;
ConVar g_CvarControl;
ConVar g_CvarWatch;
ConVar g_CvarWaveLimit;
ConVar g_CvarMaxWaves;
ConVar g_CvarStaticDelay;

char g_LogPath[PLATFORM_MAX_PATH];

// Suite state, kept across map changes.
bool g_Running;
ArrayList g_Maps;
int g_MapIndex;
ArrayList g_Summary;
int g_TotalPass;
int g_TotalFail;
int g_TotalWarn;

// Per map.
char g_Map[64];
char g_Popfile[128];
bool g_StaticOnly;
int g_MapPass;
int g_MapFail;
int g_MapWarn;
int g_WavesPassed;
int g_WavesRun;
int g_MaxWaves;
int g_WaveIndex;
TestState g_State;
float g_StateAt;
bool g_Forced;
bool g_Toggled;
// When, in StateSeconds, the game first showed the merc as ready between
// waves (0 = not yet). A ready sent while the round restarts is ignored.
float g_ReadyTakenAt;
bool g_KillNoted;
bool g_ModelsPending;
int g_MercUserId;

// Per wave.
int g_Spawned;
int g_Giants;
int g_Tanks;
int g_Busters;
int g_Killed;
int g_RobotModels;
int g_OtherModels;
int g_Moved;
int g_Stuck;
// Those of g_Stuck that are Spies.
int g_StuckSpies;
int g_Currency;
int g_FlagPickups;
int g_BombPickups;
int g_FlagCaptures;
int g_GamePickups;
// Credits the game had paid RED when the wave began (GameCreditsPaid).
int g_CreditsPaidAtStart;
int g_GameCredits;
int g_EventWave;
char g_WaveCheck[32];
char g_StuckClasses[256];
StringMap g_WaveNames;
float g_SpawnPos[MAXPLAYERS + 1][3];
float g_SpawnAt[MAXPLAYERS + 1];
bool g_Tracked[MAXPLAYERS + 1];

#include "renown_selftest_modes.inc"

public void OnPluginStart()
{
    g_CvarMaps = CreateConVar("aot_selftest_maps", "ctf_2fort,cp_badlands,cp_foundry,koth_viaduct,pl_upward", "AOT maps the suite runs");
    g_CvarControl = CreateConVar("aot_selftest_control", "mvm_decoy", "Real MvM map checked first as a baseline (static checks only); empty to skip");
    g_CvarWatch = CreateConVar("aot_selftest_watch", "20", "Seconds robots run free before the test kills them", _, true, 5.0);
    g_CvarWaveLimit = CreateConVar("aot_selftest_wave_limit", "300", "Seconds before a wave counts as stuck (longer for a wave whose popfile spawns for longer)", _, true, 30.0);
    g_CvarMaxWaves = CreateConVar("aot_selftest_max_waves", "0", "Waves per map; 0 runs every wave", _, true, 0.0);
    g_CvarStaticDelay = CreateConVar("aot_selftest_static_delay", "10", "Seconds after map start before the static checks", _, true, 3.0);

    RegServerCmd("sm_aottest_start", Command_Start, "Run the AOT self-test suite");
    RegServerCmd("sm_aottest_check", Command_Check, "Static AOT checks on the current map");
    RegServerCmd("sm_aottest_stop", Command_Stop, "Stop the AOT self-test suite");
    RegServerCmd("sm_aottest_summary", Command_Summary, "Print AOT self-test results");

    HookEvent("mvm_begin_wave", Event_BeginWave);
    HookEvent("mvm_wave_complete", Event_WaveComplete);
    HookEvent("mvm_wave_failed", Event_WaveFailed);
    HookEvent("player_spawn", Event_PlayerSpawn);
    HookEvent("player_death", Event_PlayerDeath);
    HookEvent("teamplay_flag_event", Event_FlagEvent);
    HookEvent("mvm_pickup_currency", Event_PickupCurrency);

    BuildPath(Path_SM, g_LogPath, sizeof(g_LogPath), "logs/aot_selftest.log");
    g_Maps = new ArrayList(ByteCountToCells(160));
    g_Summary = new ArrayList(ByteCountToCells(256));
    g_WaveNames = new StringMap();
    InitModes();

    // srcds ... -renown_selftest "<entries>" [-renown_selftest_quit]: run the
    // suite once the server is up, and quit after.
    if (FindCommandLineParam("-renown_selftest"))
    {
        CreateTimer(8.0, Timer_AutoStart, _, 0);
    }
}

public Action Timer_AutoStart(Handle timer)
{
    char list[1024];
    GetCommandLineParam("-renown_selftest", list, sizeof(list), "");
    if (list[0] == '-' || list[0] == '\0')
    {
        list[0] = '\0';
    }
    ServerCommand("sm_aottest_start %s", list);
    return Plugin_Stop;
}

#include "renown_selftest_commands.inc"

#include "renown_selftest_flow.inc"

#include "renown_selftest_static.inc"

#include "renown_selftest_season.inc"

#include "renown_selftest_assets.inc"

#include "renown_selftest_wavestart.inc"

#include "renown_selftest_wavelimit.inc"

#include "renown_selftest_wavetick.inc"

#include "renown_selftest_events.inc"

#include "renown_selftest_arrival.inc"

#include "renown_selftest_drops.inc"
