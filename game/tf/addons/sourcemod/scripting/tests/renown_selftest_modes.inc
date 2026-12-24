// Renown mode checks for the self-test (renown_aot_selftest.sp). Test
// servers only, never shipped.
//
// A suite entry is "map", "map@mode", "map@mode+modifier+modifier" or any of
// those with "#waves" at the end:
//   mvm_decoy@rift                     a whole Mission, every wave
//   mvm_decoy@expedition#6             six Expedition waves
//   mvm_decoy@rift+low_gravity+hardcore#2
//   mvm_decoy@expedition+gauntlet#6    a Gauntlet: six waves with perk picks,
//                                      then wipes past the Spare Parts; the
//                                      wave still starts again (#239)
//                                      (renown_selftest_gauntlet.inc)
//   mvm_decoy@expedition+escort#1      an Escort: the robots come for the
//                                      Civilian and it shoots back
//                                      (renown_selftest_civilian.inc)
//   mvm_decoy@rift+x10+squad10#1       robots for a squad of ten with x10
//                                      (renown_selftest_scale.inc)
//   mvm_decoy@rift+queue+heads#3       a Mission the queue started
//                                      (renown_selftest_queue.inc), with
//                                      every robot dropping its head
//                                      (renown_selftest_heads.inc)
//   ctf_2fort                          an AOT map (mode aot)
//   ctf_2fort=adv_rodeotron#5          an AOT map with this mission, not a
//                                      random one (renown_selftest_mission.inc)
//
// The Renown test build (renown.sp compiled with RENOWN_TESTS=1) prints a
// "[RENOWN TRACE] <kind> <detail>" line at each moment that matters and hands
// it to Renown_OnTrace below. The suite plays the part a merc would:
//   - credit packs are moved onto the stand-in merc, so it picks them up;
//   - it stands on an opened extraction Teleporter until its haul is banked;
//   - it follows the escort Courier and takes down robots that come within
//     reach of it, the way a defender shoots the bomb carrier first;
//   - it hits a Halloween boss until the boss is down.
// Then each wave and each map checks that Renown saw what it should:
//   wave start and clear, robots counted, credits and XP, the run starting
//   in the right mode and ending won, extraction, haul, boss, escort and
//   modifiers.

#define MODES_MERC_NAME "Renown Test Merc"

char g_EntryMode[16];
char g_EntryMods[128];
int g_EntryWaves;
// The entry plays a queue run, or drops every robot's head.
bool g_EntryQueue;
bool g_EntryHeads;
char g_Label[160];

StringMap g_TraceMap;
StringMap g_TraceWave;
char g_RunStartDetail[192];
char g_RunEndDetail[192];
char g_TraceNotes[512];
int g_ModifierBits = -1;
int g_StuckRemoved;

bool g_Hold;
float g_HoldPos[3];
bool g_Post;
float g_PostPos[3];
bool g_FollowCourier;
// The Courier's userid, from the escort_start trace.
int g_CourierUserId;
int g_BossRef = INVALID_ENT_REFERENCE;
float g_BossAt;
int g_WaveCheckSerial;
// A rolling Expedition wave starts while the suite still closes the one
// before, so "Renown saw the wave start" is kept apart from the per-wave
// counts: seen since the last clear, and moved to the cleared wave with it.
bool g_StartSeen;
bool g_ClearedWaveHadStart;

void InitModes()
{
    g_TraceMap = new StringMap();
    g_TraceWave = new StringMap();
    InitCivilian();
}

// ---------------------------------------------------------------- entries

// Splits an entry into its map and the mode, modifiers and wave cap.
void ParseSuiteEntry(const char[] entry, char[] map, int maxlen)
{
    char text[160];
    strcopy(text, sizeof(text), entry[(entry[0] == '!') ? 1 : 0]);
    g_EntryWaves = 0;
    int hash = FindCharInString(text, '#');
    if (hash != -1)
    {
        g_EntryWaves = StringToInt(text[hash + 1]);
        text[hash] = '\0';
    }
    g_EntryMods[0] = '\0';
    int plus = FindCharInString(text, '+');
    if (plus != -1)
    {
        strcopy(g_EntryMods, sizeof(g_EntryMods), text[plus + 1]);
        ReplaceString(g_EntryMods, sizeof(g_EntryMods), "+", ",");
        text[plus] = '\0';
    }
    g_EntryMode[0] = '\0';
    int at = FindCharInString(text, '@');
    if (at != -1)
    {
        strcopy(g_EntryMode, sizeof(g_EntryMode), text[at + 1]);
        text[at] = '\0';
    }
    char named[160];
    strcopy(named, sizeof(named), text);
    ParseEntryMission(text);
    strcopy(map, maxlen, text);
    if (g_EntryMode[0] == '\0')
    {
        strcopy(g_EntryMode, sizeof(g_EntryMode), strncmp(map, "mvm_", 4, false) == 0 ? "rift" : "aot");
    }
    strcopy(g_Label, sizeof(g_Label), named);
    if (!StrEqual(g_EntryMode, strncmp(map, "mvm_", 4, false) == 0 ? "rift" : "aot"))
    {
        Format(g_Label, sizeof(g_Label), "%s@%s", g_Label, g_EntryMode);
    }
    if (g_EntryMods[0] != '\0')
    {
        Format(g_Label, sizeof(g_Label), "%s+%s", g_Label, g_EntryMods);
    }
    // Parts the suite plays itself (renown_selftest_queue.inc,
    // renown_selftest_heads.inc), and an objective, which is set as
    // renown_objective: none of them is a modifier.
    g_EntryQueue = TakeEntryPart("queue");
    g_EntryHeads = TakeEntryPart("heads");
    ParseEntrySquad();
    ParseEntryObjective();
}

// Takes a part out of the entry's modifier list; true when it was there.
bool TakeEntryPart(const char[] part)
{
    char parts[8][32];
    int count = ExplodeString(g_EntryMods, ",", parts, sizeof(parts), sizeof(parts[]));
    bool found = false;
    char rest[128];
    rest[0] = '\0';
    for (int index = 0; index < count; index++)
    {
        if (StrEqual(parts[index], part))
        {
            found = true;
        }
        else if (parts[index][0] != '\0')
        {
            Format(rest, sizeof(rest), "%s%s%s", rest, rest[0] != '\0' ? "," : "", parts[index]);
        }
    }
    strcopy(g_EntryMods, sizeof(g_EntryMods), rest);
    return found;
}

bool g_ModeHooked;

// Before the map change: Renown reads renown_mode when the map starts.
void ApplyEntryMode()
{
    ConVar mode = FindConVar("renown_mode");
    if (mode != null && !g_ModeHooked)
    {
        g_ModeHooked = true;
        mode.AddChangeHook(OnRenownModeChanged);
    }
    ServerCommand("renown_mode %s", g_EntryMode);
    ApplyEntryObjective();
    ApplyEntryMission();
}

// Renown reports AOT as "rift" (a Mission on a normal map).
bool IsEntryModeValue(const char[] value)
{
    return StrEqual(value, g_EntryMode, false) || (StrEqual(g_EntryMode, "aot") && StrEqual(value, "rift", false));
}

// The server's renown.cfg runs on every map start and sets renown_mode to
// its own value, just before Renown reads it. While the suite runs, the
// entry's mode wins: it is put back the moment the config changes it.
public void OnRenownModeChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (!g_Running || g_EntryMode[0] == '\0' || IsEntryModeValue(newValue))
    {
        return;
    }
    convar.SetString(g_EntryMode);
}

// A fallback for OnRenownModeChanged: if Renown still read another mode from
// the server's config, put the entry's mode back and start the run over in
// it.
public void OnConfigsExecuted()
{
    if (!g_Running || g_StaticOnly || g_EntryMode[0] == '\0')
    {
        return;
    }
    ConVar mode = FindConVar("renown_mode");
    if (mode == null)
    {
        return;
    }
    char current[16];
    mode.GetString(current, sizeof(current));
    // "rift" on a map that is not an MvM map is AOT to Renown.
    bool mvmMap = strncmp(g_Map, "mvm_", 4, false) == 0;
    if (StrEqual(current, g_EntryMode, false) || (!mvmMap && StrEqual(g_EntryMode, "aot") && StrEqual(current, "rift", false)))
    {
        return;
    }
    // Renown read the config's mode in its own OnConfigsExecuted, which runs
    // before this one; only its command switches it now.
    Info("the server config set renown_mode %s; back to %s and the run starts over", current, g_EntryMode);
    ServerCommand("sm_renown_test_mode %s", g_EntryMode);
    ServerCommand("sm_renown_start");
}

bool IsEndlessMvm()
{
    ConVar endless = FindConVar("tf_mvm_endless_force_on");
    return endless != null && endless.BoolValue;
}

bool HasRenownTrace()
{
    return CommandExists("sm_renown_test_modifiers");
}

#include "renown_selftest_mission.inc"

#include "renown_selftest_gauntlet.inc"

#include "renown_selftest_civilian.inc"

#include "renown_selftest_scale.inc"

#include "renown_selftest_queue.inc"

#include "renown_selftest_heads.inc"

#include "renown_selftest_traces.inc"

#include "renown_selftest_posts.inc"

#include "renown_selftest_waves.inc"

#include "renown_selftest_finish.inc"
