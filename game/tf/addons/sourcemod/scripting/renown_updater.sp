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
// that changed, checks the size and CRC32 of each, and tells the mercs on the
// server in one chat line. The files go in when the map ends, so a run is
// never touched; SourceMod loads a plugin again at a map change when its file
// changed. An empty server changes map at once.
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
// data/renown-updater/running.txt holds the commit this server runs.
// sm_renown_update (rcon flag): check now, and say what runs.

#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <ripext>
#include <renown_chat>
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
#define UPDATE_TRIAL 30.0 // seconds into a map before a new build is judged
#define UPDATE_TRIAL_STARTS 3 // loads without a verdict before it goes back
#define UPDATE_MAX_FILES 2048
#define SELF "addons/sourcemod/plugins/renown_updater.smx"

public Plugin myinfo =
{
    name = "Renown updater",
    author = "Renown",
    description = "Installs new Renown releases at the map change",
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
bool g_Busy;         // a check or a download runs
bool g_Ready;        // every file of g_Version is in the stage folder
bool g_Installed;    // swapped in at this map change; the new plugin takes over
bool g_Trial;        // this build still has to prove it loads
bool g_Undone;       // the build before this one is back on disk
bool g_OnMap;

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
    StartTrial();
    CreateTimer(UPDATE_EVERY, Timer_Check, _, TIMER_REPEAT);
}

public void OnMapStart()
{
    g_OnMap = true;
}

public void OnConfigsExecuted()
{
    if (g_Trial || g_Undone)
    {
        CreateTimer(UPDATE_TRIAL, Timer_JudgeTrial, _, TIMER_FLAG_NO_MAPCHANGE);
        return;
    }
    CheckForUpdate();
}

public void OnMapEnd()
{
    g_OnMap = false;
    if (g_Ready)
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
        g_Ready ? ", next map: " : g_Busy ? ", fetching " : "", g_Ready || g_Busy ? g_Version : "");
    if (!CheckForUpdate())
    {
        ReplyToCommand(client, "No check: off, a local build, or one under way");
    }
    return Plugin_Handled;
}

// ---------------------------------------------------------------- check

bool CheckForUpdate()
{
    char channel[16];
    g_Channel.GetString(channel, sizeof(channel));
    if (!StrEqual(channel, "stable") || strlen(RENOWN_BUILD_COMMIT) != 40
        || g_Busy || g_Ready || g_Installed || g_Trial || g_Undone || !g_OnMap)
    {
        return false;
    }
    char path[PLATFORM_MAX_PATH];
    WorkPath(path, sizeof(path), "stable.txt");
    g_Busy = true;
    g_Version[0] = '\0';
    Fetch("stable.txt", path, OnChannelFetched);
    return true;
}

void Fetch(const char[] from, const char[] to, HTTPFileCallback callback)
{
    char url[512];
    Format(url, sizeof(url), "%s/%s", UPDATE_ROOT, from);
    HTTPRequest request = new HTTPRequest(url);
    request.Timeout = 120;
    request.DownloadFile(to, callback);
}

void StopFetch(const char[] why)
{
    g_Busy = false;
    g_Files.Clear();
    if (why[0] != '\0')
    {
        LogError("Renown update%s%s: %s", g_Version[0] != '\0' ? " " : "", g_Version, why);
    }
}

void OnChannelFetched(HTTPStatus status, any value, const char[] error)
{
    if (status != HTTPStatus_OK)
    {
        char why[160];
        Format(why, sizeof(why), "stable.txt answered %d %s", status, error);
        StopFetch(why);
        return;
    }
    char path[PLATFORM_MAX_PATH], why[160];
    WorkPath(path, sizeof(path), "stable.txt");
    if (!ReadBuild(path, why, sizeof(why)))
    {
        StopFetch(why);
        return;
    }
    g_Next = 0;
    RequestFrame(Frame_NextFile);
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
    bool older = build.GetNum("time") < RENOWN_BUILD_TIME && build.GetNum("rollback") != 1;
    if (StrEqual(g_Version, RENOWN_PLUGIN_VERSION) || StrEqual(g_Version, bad) || older)
    {
        delete build;
        return false;
    }
    if (!IsPlainPath(g_Version) || StrContains(g_Version, "/") != -1 || !build.JumpToKey("files") || !build.GotoFirstSubKey())
    {
        delete build;
        strcopy(why, size, "stable.txt names no version or files");
        return false;
    }
    bool hasSelf = false;
    UpdateFile file;
    char crc[16];
    do
    {
        build.GetString("path", file.path, sizeof(file.path));
        // "x" plus 8 hex digits: KeyValues turns a bare "03e93692" into a
        // number. Builds before the x still give 8 digits when they survive.
        build.GetString("crc", crc, sizeof(crc));
        strcopy(file.crc, sizeof(file.crc), crc[crc[0] == 'x' ? 1 : 0]);
        file.size = build.GetNum("size", -1);
        file.slot = g_Files.Length;
        if (!CanUpdate(file.path) || file.size < 0 || strlen(crc) != (crc[0] == 'x' ? 9 : 8) || file.slot >= UPDATE_MAX_FILES)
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
    if (!hasSelf)
    {
        strcopy(why, size, "stable.txt has no renown_updater.smx");
        g_Files.Clear();
        return false;
    }
    return true;
}

// One file per frame: compare it with the one on disk, fetch it when it differs.
void Frame_NextFile()
{
    if (!g_Busy)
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
        RequestFrame(Frame_NextFile);
        return;
    }
    char from[PLATFORM_MAX_PATH + 80], to[PLATFORM_MAX_PATH];
    Format(from, sizeof(from), "builds/%s/%s", g_Version, file.path);
    SlotPath("stage", file.slot, to, sizeof(to));
    Fetch(from, to, OnFileFetched);
}

void OnFileFetched(HTTPStatus status, any value, const char[] error)
{
    if (!g_Busy || g_Next >= g_Files.Length)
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
    RequestFrame(Frame_NextFile);
}

void UpdateReady()
{
    g_Busy = false;
    if (g_Files.Length == 0)
    {
        return;
    }
    g_Ready = true;
    if (CountPeople() > 0)
    {
        LogMessage("Renown %s is here (%d files), it loads at the next map change", g_Version, g_Files.Length);
        RenownChatAll("A new Renown build loads at the next map");
        return;
    }
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    LogMessage("Renown %s is here (%d files), changing to %s to load it on this empty server", g_Version, g_Files.Length, map);
    ForceChangeLevel(map, "Renown update");
}

// ---------------------------------------------------------------- install

// Moves the staged files in. This plugin's own file goes last: until it is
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

// ---------------------------------------------------------------- trial

// On load: a trial.txt means a build went in that nobody has seen work yet.
void StartTrial()
{
    char path[PLATFORM_MAX_PATH], version[64], from[64];
    WorkPath(path, sizeof(path), "trial.txt");
    if (!FileExists(path))
    {
        return;
    }
    KeyValues trial = new KeyValues("trial");
    trial.ImportFromFile(path);
    trial.GetString("version", version, sizeof(version));
    trial.GetString("from", from, sizeof(from));
    int starts = trial.GetNum("starts") + 1;
    trial.SetNum("starts", starts);
    trial.ExportToFile(path);
    delete trial;

    if (StrEqual(version, RENOWN_PLUGIN_VERSION))
    {
        if (starts > UPDATE_TRIAL_STARTS)
        {
            RejectTrial("the server stopped before it was up, again and again");
            return;
        }
        g_Trial = true;
        ServerCommand("sm_reload_translations");
        return;
    }
    if (StrEqual(from, RENOWN_PLUGIN_VERSION))
    {
        LogError("Renown update %s was cut off, the files it replaced go back", version);
        RestoreBackup();
        g_Undone = true;
        return;
    }
    // A server package was installed over it.
    DeleteFile(path);
}

Action Timer_JudgeTrial(Handle timer)
{
    if (g_Trial)
    {
        g_Trial = false;
        Handle renown = FindPluginByFile("renown.smx");
        Handle aot = FindPluginByFile("aot.smx");
        if (renown == null || GetPluginStatus(renown) != Plugin_Running)
        {
            RejectTrial("renown.smx does not run");
        }
        else if (aot != null && (GetPluginStatus(aot) == Plugin_Failed || GetPluginStatus(aot) == Plugin_Error))
        {
            RejectTrial("aot.smx does not run");
        }
    }
    if (!g_Undone)
    {
        char path[PLATFORM_MAX_PATH];
        WorkPath(path, sizeof(path), "trial.txt");
        DeleteFile(path);
        LogMessage("Renown %s runs", RENOWN_PLUGIN_VERSION);
        CheckForUpdate();
        return Plugin_Stop;
    }
    // Load the build that went back now, not at the end of the map.
    g_Undone = false;
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    ForceChangeLevel(map, "Renown update undone");
    return Plugin_Stop;
}

void RejectTrial(const char[] why)
{
    LogError("Renown update %s: %s. The build before it goes back, and this one is not installed again", RENOWN_PLUGIN_VERSION, why);
    WriteLine("bad.txt", RENOWN_PLUGIN_VERSION);
    RestoreBackup();
    g_Undone = true;
}

// Puts the replaced files back and deletes the ones the build added. They are
// written again, not moved: SourceMod loads a plugin again only when its file
// is newer than the one it loaded.
void RestoreBackup()
{
    char path[PLATFORM_MAX_PATH], live[PLATFORM_MAX_PATH], backup[PLATFORM_MAX_PATH], key[12];
    WorkPath(path, sizeof(path), "trial.txt");
    KeyValues trial = new KeyValues("trial");
    if (trial.ImportFromFile(path) && trial.JumpToKey("files") && trial.GotoFirstSubKey())
    {
        do
        {
            trial.GetSectionName(key, sizeof(key));
            trial.GetString("path", live, sizeof(live));
            if (!CanUpdate(live))
            {
                continue;
            }
            SlotPath("backup", StringToInt(key), backup, sizeof(backup));
            if (FileExists(backup))
            {
                if (!CopyFile(backup, live))
                {
                    LogError("Renown update: cannot put %s back", live);
                }
            }
            else if (trial.GetNum("new") == 1)
            {
                DeleteFile(live);
            }
        }
        while (trial.GotoNextKey());
    }
    delete trial;
    DeleteFile(path);
}
