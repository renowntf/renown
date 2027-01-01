// Keeps a Renown server on the newest release by itself.
//
// Every push to master that changes the game package is compiled, tested and
// released on GitHub's own runners (.github/workflows/release.yml), which then
// puts the build on GitHub Pages:
//
//   <UPDATE_ROOT>/stable.txt            the build live servers run
//   <UPDATE_ROOT>/builds/<version>/...  its files, by their path under tf/
//
// With renown_update_channel "stable" this plugin reads stable.txt at every
// map start and every ten minutes. For another build it downloads the files
// that changed and checks the size and CRC32 of each. They go in only when
// nobody is on: the server then changes map, and SourceMod loads a plugin
// again at a map change when its file changed. Until then it keeps reading
// stable.txt: a build that is no longer named there does not go in. Never with people on: that
// unloads plugins in the middle of the map change, and the Missions server
// crashed there on 28 Dec 2026, in a hook (#351).
//
// Safe by default:
//   - https from one fixed address, no key, and only paths CanUpdate() allows;
//   - an older build is ignored unless stable.txt says "rollback" "1" (Run
//     workflow on release.yml with the version to go back to);
//   - the files a build replaced are kept until Renown runs on it. When it
//     does not load, they go back and that build is never installed again;
//   - a build compiled by hand (no commit stamped) never updates.
// Left to the server package: extensions, cfg/, maps and materials.
//
// Files a build no longer has go out with the update that drops them, when
// they are still as the build before wrote them (renown_updater/dropped.inc).
// The ones a server package left: configs/renown_retired.txt lists them, and
// this plugin deletes them once its build runs (renown_updater/retire.inc).
//
// data/renown-updater/running.txt holds the commit this server runs.
// sm_renown_update (rcon flag): check now, and say what runs.

#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <ripext>
#tryinclude <renown_build>

#if !defined RENOWN_BUILD_COMMIT
    #define RENOWN_BUILD_COMMIT ""
#endif
#if !defined RENOWN_BUILD_TIME
    #define RENOWN_BUILD_TIME 0
#endif
#if !defined RENOWN_PLUGIN_VERSION
    #define RENOWN_PLUGIN_VERSION "local"
#endif

#define UPDATE_ROOT "https://renowntf.github.io/renown"
#define UPDATE_EVERY 600.0
#define UPDATE_EMPTY_EVERY 60.0
#define UPDATE_EMPTY_CHECKS 2 // in a row: people on their way to a new map are not on for a moment
#define UPDATE_FETCH_WITHIN 300.0 // seconds without an answer before a download is given up
#define UPDATE_CHANGE_WITHIN 10.0 // seconds this plugin's own map change may take to start
#define UPDATE_TRIAL 30.0 // seconds into a map before a new build is judged
#define UPDATE_TRIAL_STARTS 3 // loads without a verdict before it goes back
#define UPDATE_MAX_FILES 2048
#define UPDATE_DROPPED -1 // the size of a file that only moves out (dropped.inc)
#define SELF "addons/sourcemod/plugins/renown_updater.smx"

public Plugin myinfo =
{
    name = "Renown updater",
    author = "Renown",
    description = "Installs new Renown releases while the server is empty",
    version = RENOWN_PLUGIN_VERSION,
    url = "https://renown.tf"
};

enum struct UpdateFile
{
    char path[PLATFORM_MAX_PATH]; // under tf/
    int size;
    char crc[9];
    int slot; // its name in the stage and backup folders
}

#include "renown_updater/files.inc"

ConVar g_Channel;
ArrayList g_Files;
char g_Version[64];  // the build being fetched or waiting for the map change
int g_Next;
int g_Fetch;         // number of the last download; the answer to an older one is ignored
float g_FetchAt;     // when it began
bool g_Busy;         // a check or a download runs
bool g_Ready;        // every file of g_Version is in the stage folder
int g_EmptyChecks;   // checks in a row that found nobody on
float g_ChangedAt;   // when this plugin changed the map to load a build, 0.0 when it did not
bool g_Installed;    // swapped in at this map change; the new plugin takes over
bool g_Trial;        // this build still has to prove it loads
bool g_Undone;       // the build before this one is back on disk
bool g_OnMap;

#include "renown_updater/dropped.inc"
#include "renown_updater/trial.inc"
#include "renown_updater/retire.inc"

// SourceMod calls this for every plugin before the first OnPluginStart, so a
// build that crashes the server in one of those is still counted.
public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int err_max)
{
    StartTrial();
    return APLRes_Success;
}

public void OnPluginStart()
{
    g_Files = new ArrayList(sizeof(UpdateFile));
    g_Channel = CreateConVar("renown_update_channel", "off", "Which Renown builds this server installs by itself: off or stable", FCVAR_PROTECTED);
    RegAdminCmd("sm_renown_update", Command_Update, ADMFLAG_RCON, "sm_renown_update: check for a new Renown build now");
    BuildCrcTable();

    char path[PLATFORM_MAX_PATH];
    WorkPath(path, sizeof(path), "");
    MakeFolders(path);
    WorkPath(path, sizeof(path), "stage/");
    MakeFolders(path);
    WorkPath(path, sizeof(path), "backup/");
    MakeFolders(path);
    WriteLine("running.txt", RENOWN_BUILD_COMMIT);
    if (g_Trial)
    {
        ServerCommand("sm_reload_translations");
    }
    CreateTimer(UPDATE_EVERY, Timer_Check, _, TIMER_REPEAT);
    CreateTimer(UPDATE_EMPTY_EVERY, Timer_LoadWhenEmpty, _, TIMER_REPEAT);
}

public void OnMapStart()
{
    g_OnMap = true;
    g_EmptyChecks = 0;
    g_ChangedAt = 0.0;
}

public void OnConfigsExecuted()
{
    if (g_Trial || g_Undone)
    {
        CreateTimer(UPDATE_TRIAL, Timer_JudgeTrial, _, TIMER_FLAG_NO_MAPCHANGE);
        return;
    }
    RetireFiles();
    CheckForUpdate();
}

public void OnMapEnd()
{
    g_OnMap = false;
    // Only in the map change LoadBuild() made on an empty server. Counting
    // people here is no use: SourceMod may already have let them go.
    if (g_Ready && g_ChangedAt > 0.0 && GetEngineTime() - g_ChangedAt < UPDATE_CHANGE_WITHIN)
    {
        InstallUpdate();
    }
}

Action Timer_Check(Handle timer)
{
    CheckForUpdate();
    return Plugin_Continue;
}

Action Command_Update(int client, int args)
{
    ReplyToCommand(client, "Renown %s%s%s", RENOWN_PLUGIN_VERSION,
        g_Ready ? ", when nobody is on: " : g_Busy ? ", fetching " : "", g_Ready || g_Busy ? g_Version : "");
    if (!CheckForUpdate())
    {
        ReplyToCommand(client, "No check: off, a local build, or one under way");
    }
    return Plugin_Handled;
}

// ---------------------------------------------------------------- check

bool CheckForUpdate()
{
    if (g_Busy && GetEngineTime() - g_FetchAt > UPDATE_FETCH_WITHIN)
    {
        // REST in Pawn never answers when it cannot open the file to write.
        StopFetch("a download never answered, is there room on the disk and may the server write in data/renown-updater?");
    }
    char channel[16];
    g_Channel.GetString(channel, sizeof(channel));
    if (!StrEqual(channel, "stable") || strlen(RENOWN_BUILD_COMMIT) != 40
        || g_Busy || g_Installed || g_Trial || g_Undone || !g_OnMap)
    {
        return false;
    }
    char path[PLATFORM_MAX_PATH];
    WorkPath(path, sizeof(path), "stable.txt");
    g_Busy = true;
    if (!g_Ready)
    {
        g_Version[0] = '\0';
    }
    Fetch("stable.txt", path, OnChannelFetched);
    return true;
}

void Fetch(const char[] from, const char[] to, HTTPFileCallback callback)
{
    char url[512];
    Format(url, sizeof(url), "%s/%s", UPDATE_ROOT, from);
    HTTPRequest request = new HTTPRequest(url);
    request.Timeout = 120;
    g_FetchAt = GetEngineTime();
    request.DownloadFile(to, callback, ++g_Fetch);
}

// A build that waits for an empty server stays ready.
void StopFetch(const char[] why)
{
    g_Busy = false;
    if (!g_Ready)
    {
        g_Files.Clear();
    }
    if (why[0] != '\0')
    {
        LogError("Renown update%s%s: %s", g_Version[0] != '\0' ? " " : "", g_Version, why);
    }
}

void OnChannelFetched(HTTPStatus status, any fetch, const char[] error)
{
    if (!g_Busy || g_Installed || fetch != g_Fetch)
    {
        return;
    }
    if (status != HTTPStatus_OK)
    {
        char why[160];
        Format(why, sizeof(why), "stable.txt answered %d %s", status, error);
        StopFetch(why);
        return;
    }
    char path[PLATFORM_MAX_PATH], why[160];
    WorkPath(path, sizeof(path), "stable.txt");
    if (g_Ready)
    {
        char now[64];
        ReadListVersion("stable.txt", now, sizeof(now));
        if (now[0] == '\0')
        {
            StopFetch("stable.txt names no version");
            return;
        }
        if (StrEqual(now, g_Version))
        {
            StopFetch("");
            return;
        }
        LogMessage("Renown %s does not go in, stable.txt names %s now", g_Version, now);
        g_Ready = false;
    }
    if (!ReadBuild(path, why, sizeof(why)))
    {
        StopFetch(why);
        return;
    }
    g_Next = 0;
    RequestFrame(Frame_NextFile, g_Fetch);
}

// Reads the build stable.txt names into g_Version and g_Files. False, with
// why empty, when this server already runs what it should.
bool ReadBuild(const char[] path, char[] why, int size)
{
    why[0] = '\0';
    g_Files.Clear();
    KeyValues build = new KeyValues("renown");
    if (!build.ImportFromFile(path))
    {
        delete build;
        strcopy(why, size, "stable.txt is not readable");
        return false;
    }
    build.GetString("version", g_Version, sizeof(g_Version));
    char bad[64];
    ReadLine("bad.txt", bad, sizeof(bad));
    if (StrEqual(g_Version, RENOWN_PLUGIN_VERSION))
    {
        KeepRunningList();
    }
    bool older = build.GetNum("time") < RENOWN_BUILD_TIME && build.GetNum("rollback") != 1;
    if (StrEqual(g_Version, RENOWN_PLUGIN_VERSION) || StrEqual(g_Version, bad) || older)
    {
        delete build;
        return false;
    }
    int count = build.GetNum("count"); // 0 in builds from before it
    if (!IsPlainPath(g_Version) || StrContains(g_Version, "/") != -1 || !build.JumpToKey("files") || !build.GotoFirstSubKey())
    {
        delete build;
        strcopy(why, size, "stable.txt names no version or files");
        return false;
    }
    bool hasSelf = false;
    UpdateFile file;
    do
    {
        file.slot = g_Files.Length;
        if (!ReadEntry(build, file) || file.slot >= UPDATE_MAX_FILES)
        {
            Format(why, size, "stable.txt lists a file this server does not take: %s", file.path);
            g_Files.Clear();
            delete build;
            return false;
        }
        hasSelf = hasSelf || StrEqual(file.path, SELF);
        g_Files.PushArray(file);
    }
    while (build.GotoNextKey());
    delete build;
    // A list that was cut off between two files reads like a whole one.
    if (count > 0 && count != g_Files.Length)
    {
        Format(why, size, "stable.txt did not arrive whole (%d of %d files), next check tries again", g_Files.Length, count);
        g_Files.Clear();
        return false;
    }
    if (!hasSelf)
    {
        strcopy(why, size, "stable.txt has no renown_updater.smx");
        g_Files.Clear();
        return false;
    }
    return true;
}

// One file per frame: compare it with the one on disk, fetch it when it differs.
void Frame_NextFile(any fetch)
{
    if (!g_Busy || fetch != g_Fetch)
    {
        return;
    }
    if (g_Next >= g_Files.Length)
    {
        UpdateReady();
        return;
    }
    UpdateFile file;
    g_Files.GetArray(g_Next, file);
    if (IsFile(file.path, file))
    {
        g_Files.Erase(g_Next);
        RequestFrame(Frame_NextFile, g_Fetch);
        return;
    }
    char from[PLATFORM_MAX_PATH + 80], to[PLATFORM_MAX_PATH];
    Format(from, sizeof(from), "builds/%s/%s", g_Version, file.path);
    SlotPath("stage", file.slot, to, sizeof(to));
    Fetch(from, to, OnFileFetched);
}

void OnFileFetched(HTTPStatus status, any fetch, const char[] error)
{
    if (!g_Busy || fetch != g_Fetch || g_Next >= g_Files.Length)
    {
        return;
    }
    UpdateFile file;
    g_Files.GetArray(g_Next, file);
    char path[PLATFORM_MAX_PATH], why[PLATFORM_MAX_PATH + 96];
    SlotPath("stage", file.slot, path, sizeof(path));
    if (status != HTTPStatus_OK || !IsFile(path, file))
    {
        Format(why, sizeof(why), "%s did not arrive whole (answer %d %s), next check tries again", file.path, status, error);
        StopFetch(why);
        return;
    }
    g_Next++;
    RequestFrame(Frame_NextFile, g_Fetch);
}

void UpdateReady()
{
    g_Busy = false;
    if (g_Files.Length == 0)
    {
        return;
    }
    AddDropped();
    g_Ready = true;
    g_EmptyChecks = 0;
    LogMessage("Renown %s is here (%d files), it loads when nobody is on", g_Version, g_Files.Length);
}

// Renown keeps a seat for a merc who dropped out of a run (shorthanded.inc).
// A new map would end that run while they are on their way back (#698).
bool IsSeatHeld()
{
    ConVar held = FindConVar("renown_seats_held");
    return held != null && held.IntValue > 0;
}

Action Timer_LoadWhenEmpty(Handle timer)
{
    if (!g_Ready || !g_OnMap || CountPeople() > 0 || IsSeatHeld())
    {
        g_EmptyChecks = 0;
        return Plugin_Continue;
    }
    if (++g_EmptyChecks >= UPDATE_EMPTY_CHECKS)
    {
        g_EmptyChecks = 0;
        LoadBuild();
    }
    return Plugin_Continue;
}

void LoadBuild()
{
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    LogMessage("Renown %s goes in (%d files), changing to %s on this empty server", g_Version, g_Files.Length, map);
    g_ChangedAt = GetEngineTime();
    ForceChangeLevel(map, "Renown update");
}

// ---------------------------------------------------------------- install

// Moves the staged files in and the dropped ones out. This plugin's own file goes last: until it is
// in, a restart finds the old updater, which puts everything back.
void InstallUpdate()
{
    g_Ready = false;
    KeyValues trial = new KeyValues("trial");
    trial.SetString("version", g_Version);
    trial.SetString("from", RENOWN_PLUGIN_VERSION);
    trial.JumpToKey("files", true);
    UpdateFile file;
    char key[12], path[PLATFORM_MAX_PATH];
    for (int i = 0; i < g_Files.Length; i++)
    {
        g_Files.GetArray(i, file);
        IntToString(file.slot, key, sizeof(key));
        trial.JumpToKey(key, true);
        trial.SetString("path", file.path);
        trial.SetNum("new", FileExists(file.path) ? 0 : 1);
        trial.GoBack();
        SlotPath("backup", file.slot, path, sizeof(path));
        DeleteFile(path);
    }
    trial.Rewind();
    WorkPath(path, sizeof(path), "trial.txt");
    bool saved = trial.ExportToFile(path);
    delete trial;
    if (!saved)
    {
        LogError("Renown update %s: cannot write %s, nothing changed", g_Version, path);
        return;
    }

    // Two rounds: every other file, then this plugin's own.
    for (int round = 0; round < 2; round++)
    {
        for (int i = 0; i < g_Files.Length; i++)
        {
            g_Files.GetArray(i, file);
            if (StrEqual(file.path, SELF) != (round == 1) || SwapIn(file))
            {
                continue;
            }
            LogError("Renown update %s: cannot replace %s, the old files go back", g_Version, file.path);
            WriteLine("bad.txt", g_Version);
            RestoreBackup();
            return;
        }
    }
    g_Installed = true;
    LogMessage("Renown %s is in (%d files), was %s", g_Version, g_Files.Length, RENOWN_PLUGIN_VERSION);
    g_Files.Clear();
}
