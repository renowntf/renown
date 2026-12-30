#if defined _RENOWN_DEMOS_INCLUDED
    #endinput
#endif
#define _RENOWN_DEMOS_INCLUDED

// ---- A SourceTV recording of every run (#290) ----------------------------------
//
// With renown_demos 1 each run is one file, demos/renown-<date>-<time>__<server>
// __<map>__<mission>.dem: from the run's first wave until the run ends, the map
// changes or nobody is on. infra/game-server/demo-store.sh packs the finished
// files and deletes old ones. It knows them by their name, so a change of the
// name here is a change there too.
//
// SourceTV joins at a map load, never in the middle of one: the first map after
// renown_demos goes on has no recording.
//
// TF2 counts SourceTV as a merc at the door (CTFGameRules::ClientConnected counts
// all who have no FL_FAKECLIENT), so tf_mvm_max_connected_players 6 would let in
// five mercs. SetRenownMaxMercs adds SourceTV's seat to the cvar and
// GetRenownMaxMercs takes it off again. The robots are not touched: TF2 only
// takes players with FL_FAKECLIENT as robots.

#define RENOWN_DEMO_FOLDER "demos"
// TF2 and StAC keep a demo's name in 128 bytes.
#define RENOWN_DEMO_MAX_PATH 128
#define RENOWN_DEMO_SERVER_MAX 17
#define RENOWN_DEMO_NAME_MAX 33
// Seconds a recording goes on after the run: the win or the wipe is in it.
#define RENOWN_DEMO_TAIL 5
// Seconds until the file must be on disk.
#define RENOWN_DEMO_FILE_WAIT 5

enum RenownDemoStep
{
    RenownDemo_Wait = 0,
    RenownDemo_Start,
    RenownDemo_Stop
};

ConVar g_CvarDemos;
// The file being recorded, "" when none is.
char g_RenownDemoPath[RENOWN_DEMO_MAX_PATH];
char g_RenownDemoRunId[64];
int g_RenownDemoStartedAt;
// When the run of this recording ended, 0 while it goes on.
int g_RenownDemoRunEndedAt;
bool g_RenownDemoFileSeen;
// No recording works on this map; the log has the reason.
bool g_RenownDemoGaveUp;
// What SetRenownMaxMercs wrote last, and SourceTV's seats in it.
int g_RenownMaxMercsWritten;
int g_RenownTvSeats;

void CreateRenownDemoConVars()
{
    g_CvarDemos = CreateConVar("renown_demos", "0", "Record every run with SourceTV into tf/demos; SourceTV joins at the next map load", _, true, 0.0, true, 1.0);
    // Lives through map changes.
    CreateTimer(1.0, Timer_RenownDemo, _, TIMER_REPEAT);
}

public Action Timer_RenownDemo(Handle timer)
{
    RefreshRenownMaxMercs();
    if (g_CvarDemos.BoolValue)
    {
        ApplyRenownTvConVars();
    }
    TickRenownDemo();
    return Plugin_Continue;
}

// ---- SourceTV's seat -------------------------------------------------------------

// SourceTV and replay clients that TF2 counts as mercs.
int CountRenownTvSeats()
{
    int seats = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && (IsClientSourceTV(client) || IsClientReplay(client)) && (GetEntityFlags(client) & FL_FAKECLIENT) == 0)
        {
            seats++;
        }
    }
    return seats;
}

// The mercs a limit stands for. Any value but the one written here is a cfg
// file's or a test's own, with no seat for SourceTV in it.
int RenownMercsOfLimit(int limit, int written, int seats)
{
    return seats > 0 && limit == written ? limit - seats : limit;
}

// The most mercs the server takes. Everything that sets
// tf_mvm_max_connected_players goes through here.
void SetRenownMaxMercs(int mercs)
{
    if (g_CvarMvmMaxConnectedPlayers == null)
    {
        return;
    }
    g_RenownTvSeats = CountRenownTvSeats();
    g_RenownMaxMercsWritten = mercs + g_RenownTvSeats;
    SetConVarInt(g_CvarMvmMaxConnectedPlayers, g_RenownMaxMercsWritten);
}

int GetRenownMaxMercs()
{
    if (g_CvarMvmMaxConnectedPlayers == null)
    {
        return 6;
    }
    return RenownMercsOfLimit(GetConVarInt(g_CvarMvmMaxConnectedPlayers), g_RenownMaxMercsWritten, g_RenownTvSeats);
}

// SourceTV came or went, or a cfg file wrote the plain number again.
void RefreshRenownMaxMercs()
{
    if (g_CvarMvmMaxConnectedPlayers == null)
    {
        return;
    }
    int seats = CountRenownTvSeats();
    if (seats == g_RenownTvSeats && (seats == 0 || GetConVarInt(g_CvarMvmMaxConnectedPlayers) == g_RenownMaxMercsWritten))
    {
        return;
    }
    SetRenownMaxMercs(GetRenownMaxMercs());
}

// ---- Recording -------------------------------------------------------------------

void SetRenownTvConVar(const char[] name, int value)
{
    ConVar cvar = FindConVar(name);
    if (cvar != null && cvar.IntValue != value)
    {
        cvar.IntValue = value;
    }
}

// SourceTV is there to record: nobody can watch, and TF2 records nothing by
// itself. Without a delay the file ends where the run does.
void ApplyRenownTvConVars()
{
    SetRenownTvConVar("tv_enable", 1);
    SetRenownTvConVar("tv_autorecord", 0);
    SetRenownTvConVar("tv_maxclients", 0);
    SetRenownTvConVar("tv_delay", 0);
}

bool IsRenownSourceTvHere()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsClientSourceTV(client))
        {
            return true;
        }
    }
    return false;
}

// The mercs on. The test build's stand-ins count: they play a recorded run in
// sm_renown_test_demos.
int CountRenownDemoMercs()
{
    int mercs = CountRenownPlaylistHumans();
#if defined RENOWN_TESTS
    for (int client = 1; client <= MaxClients; client++)
    {
        mercs += IsRenownTestMerc(client) ? 1 : 0;
    }
#endif
    return mercs;
}

// What to do this second. `inWave`: a wave of a live run is being played.
// `endedFor`: seconds since the recorded run ended, -1 while it goes on.
RenownDemoStep RenownDemoNextStep(bool wanted, bool recording, int humans, bool inWave, bool otherRun, int endedFor, char[] reason, int maxlen)
{
    reason[0] = '\0';
    if (!recording)
    {
        return wanted && humans > 0 && inWave ? RenownDemo_Start : RenownDemo_Wait;
    }
    if (!wanted)
    {
        strcopy(reason, maxlen, "renown_demos is off");
    }
    else if (humans < 1)
    {
        strcopy(reason, maxlen, "nobody is on");
    }
    else if (otherRun)
    {
        strcopy(reason, maxlen, "a new run");
    }
    else if (endedFor >= RENOWN_DEMO_TAIL)
    {
        strcopy(reason, maxlen, "the run ended");
    }
    return reason[0] == '\0' ? RenownDemo_Wait : RenownDemo_Stop;
}

void TickRenownDemo()
{
    bool recording = g_RenownDemoPath[0] != '\0';
    int now = GetTime();
    if (recording && !g_RunActive && g_RenownDemoRunEndedAt == 0)
    {
        g_RenownDemoRunEndedAt = now;
    }
    int endedFor = g_RenownDemoRunEndedAt == 0 ? -1 : now - g_RenownDemoRunEndedAt;
    // A second run can go on under the first one's id: it is another run once
    // the first one ended.
    bool otherRun = g_RunActive && (g_RenownDemoRunEndedAt != 0 || !StrEqual(g_RunId, g_RenownDemoRunId));
    // A run is set up at the map start; its first wave starts the play clock.
    bool inWave = g_RunActive && g_RunWaveTimed;

    char reason[32];
    RenownDemoStep step = RenownDemoNextStep(g_CvarDemos.BoolValue, recording, CountRenownDemoMercs(), inWave, otherRun, endedFor, reason, sizeof(reason));
    if (step == RenownDemo_Stop)
    {
        StopRenownDemo(reason);
    }
    else if (step == RenownDemo_Start && !g_RenownDemoGaveUp)
    {
        StartRenownDemo();
    }
    else if (recording && !g_RenownDemoFileSeen && now - g_RenownDemoStartedAt >= RENOWN_DEMO_FILE_WAIT)
    {
        CheckRenownDemoFile();
    }
}

void StartRenownDemo()
{
    if (!IsRenownSourceTvHere())
    {
        g_RenownDemoGaveUp = true;
        LogMessage("Renown demo: runs on %s are not recorded, SourceTV joins at the next map load", g_CurrentMap);
        return;
    }
    if (!DirExists(RENOWN_DEMO_FOLDER))
    {
        CreateDirectory(RENOWN_DEMO_FOLDER, FPERM_U_READ | FPERM_U_WRITE | FPERM_U_EXEC | FPERM_G_READ | FPERM_G_EXEC | FPERM_O_READ | FPERM_O_EXEC);
    }
    char when[32], server[64];
    FormatTime(when, sizeof(when), "%Y%m%d-%H%M%S");
    GetConVarString(g_CvarServerId, server, sizeof(server));
    BuildRenownDemoPath(when, server, g_CurrentMap, g_CurrentMission, g_RenownDemoPath, sizeof(g_RenownDemoPath));
    strcopy(g_RenownDemoRunId, sizeof(g_RenownDemoRunId), g_RunId);
    g_RenownDemoStartedAt = GetTime();
    g_RenownDemoRunEndedAt = 0;
    g_RenownDemoFileSeen = false;
    ServerCommand("tv_record \"%s\"", g_RenownDemoPath);
    LogMessage("Renown demo started: %s (run %s)", g_RenownDemoPath, g_RunId);
}

// Safe when nothing is recorded. At a map end TF2 closes the file by itself
// before the next map loads, so the command may run late.
void StopRenownDemo(const char[] reason)
{
    if (g_RenownDemoPath[0] == '\0')
    {
        return;
    }
    ServerCommand("tv_stoprecord");
    LogMessage("Renown demo stopped: %s (%s, %d s)", g_RenownDemoPath, reason, GetTime() - g_RenownDemoStartedAt);
    g_RenownDemoPath[0] = '\0';
    g_RenownDemoRunEndedAt = 0;
}

// From the map's end: the next map tries again.
void RenownDemoMapEnd()
{
    StopRenownDemo("the map changed");
    g_RenownDemoGaveUp = false;
}

void CheckRenownDemoFile()
{
    g_RenownDemoFileSeen = FileExists(g_RenownDemoPath);
    if (g_RenownDemoFileSeen)
    {
        return;
    }
    LogError("Renown demo: SourceTV wrote no %s; no more recordings on this map", g_RenownDemoPath);
    StopRenownDemo("no file");
    g_RenownDemoGaveUp = true;
}

// ---- The file's name -------------------------------------------------------------

// One part of the name: lower case letters, digits, '_' and '-', cut to fit,
// "none" when empty.
void CleanRenownDemoPart(const char[] from, char[] part, int maxlen)
{
    strcopy(part, maxlen, from);
    if (part[0] == '\0')
    {
        strcopy(part, maxlen, "none");
    }
    SanitizeRunIdentifier(part, maxlen);
    LowercaseRenownString(part);
}

void BuildRenownDemoPath(const char[] when, const char[] server, const char[] map, const char[] mission, char[] path, int maxlen)
{
    char serverPart[RENOWN_DEMO_SERVER_MAX], mapPart[RENOWN_DEMO_NAME_MAX], missionPart[RENOWN_DEMO_NAME_MAX];
    CleanRenownDemoPart(server, serverPart, sizeof(serverPart));
    CleanRenownDemoPart(map, mapPart, sizeof(mapPart));
    CleanRenownDemoPart(mission, missionPart, sizeof(missionPart));
    FormatEx(path, maxlen, "%s/renown-%s__%s__%s__%s.dem", RENOWN_DEMO_FOLDER, when, serverPart, mapPart, missionPart);
}
