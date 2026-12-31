#if defined _RENOWN_EXP_ROSTER_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_ROSTER_INCLUDED

// The Full Roster: a plain Expedition on an MvM map runs Renown's own
// mission, which sends every robot in the game at least once over its 12
// batches (#256), in place of the stock mission the playlist picked. The
// plugin writes it at map start to
// scripts/population/<map>_renown_roster.pop: the robots and batches of
// exp_roster_bots.inc, plus the map's part, read from the stock mission:
//   - where its robots, snipers and spies spawn
//   - the relays its first wave fires (doors, bomb paths, holograms)
//   - its cash, respawn and Sentry Buster settings
//   - the Tank's track (exp_roster_tank.inc)
// The run keeps the playlist's mission name everywhere it is reported.
// With renown_expedition_roster 0, Expeditions play the stock mission.

#define RENOWN_ROSTER_SPOTS 8
#define RENOWN_ROSTER_SPOT_LENGTH 64
#define RENOWN_ROSTER_SETTINGS 12
#define RENOWN_ROSTER_DEPTH 8
#define RENOWN_ROSTER_TOKEN 128

// The kinds of spawn spots: the robots', the snipers' and the spies'.
#define RENOWN_ROSTER_MAIN 0
#define RENOWN_ROSTER_SNIPER 1
#define RENOWN_ROSTER_SPY 2
#define RENOWN_ROSTER_KINDS 3

// The batches in the file (exp_roster_bots.inc). A multiple of 4, so its
// bosses stay away from Renown's own on every 4th when the file loops.
#define RENOWN_ROSTER_BATCHES 12
// The batch with the Tank (exp_roster_tank.inc).
#define RENOWN_ROSTER_TANK_BATCH 5

ConVar g_CvarExpRoster;
// The playlist mission the Full Roster stands in for, or "".
char g_RenownRosterFor[RENOWN_MAX_RUN_MISSION];
// The roster has a Tank on this map (exp_roster_tank.inc).
bool g_RenownRosterTank;

// What the stock mission tells about its map.
char g_RenownRosterSpots[RENOWN_ROSTER_KINDS][RENOWN_ROSTER_SPOTS][RENOWN_ROSTER_SPOT_LENGTH];
int g_RenownRosterSpotCount[RENOWN_ROSTER_KINDS];
char g_RenownRosterSettings[RENOWN_ROSTER_SETTINGS][RENOWN_ROSTER_TOKEN * 2];
int g_RenownRosterSettingCount;
char g_RenownRosterOutputs[3][512];

// The reader's place in the stock mission.
char g_RenownRosterPath[RENOWN_ROSTER_DEPTH][32];
int g_RenownRosterDepth;
char g_RenownRosterKey[RENOWN_ROSTER_TOKEN];
int g_RenownRosterWaves;
int g_RenownRosterMissionSpot;
char g_RenownRosterMissionSpots[RENOWN_ROSTER_SPOTS][RENOWN_ROSTER_SPOT_LENGTH];
int g_RenownRosterMissionSpotCount;

// The wave keys whose relays the roster's batches fire too.
char g_RenownRosterOutputKeys[][] = { "StartWaveOutput", "DoneOutput", "InitWaveOutput" };
// The stock mission's settings the roster keeps.
char g_RenownRosterSettingKeys[][] =
{
    "StartingCurrency", "RespawnWaveTime", "FixedRespawnWaveTime", "CanBotsAttackWhileInSpawnRoom",
    "EventPopfile", "Advanced", "AddSentryBusterWhenDamageDealtExceeds", "AddSentryBusterWhenKillCountExceeds"
};

void InitRenownExpRoster()
{
    g_CvarExpRoster = CreateConVar("renown_expedition_roster", "1", "Plain Expeditions on MvM maps run the Full Roster, a mission with every robot (1), or the playlist's stock mission (0)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    InitRenownRosterTank();
#if defined RENOWN_TESTS
    RegServerCmd("sm_renown_test_roster", Command_RenownTestRoster, "Test build: write this map's Full Roster, load it and check TF2 read it");
#endif
}

// Endless survival starts with this much cash at least (#88).
#define RENOWN_ROSTER_STARTING_CASH 2000

// The pure rule: the roster's starting cash, the stock mission's when higher.
int RenownRosterStartingCurrency(int missionCash)
{
    return missionCash > RENOWN_ROSTER_STARTING_CASH ? missionCash : RENOWN_ROSTER_STARTING_CASH;
}

// The cash in a kept setting written as `StartingCurrency "900"`; -1 for
// another setting.
int ReadRenownRosterStartingCurrency(const char[] setting)
{
    if (StrContains(setting, "StartingCurrency ", false) != 0)
    {
        return -1;
    }
    int quote = FindCharInString(setting, '"');
    return quote == -1 ? 0 : StringToInt(setting[quote + 1]);
}

// The pure rule: a plain (one wave) Expedition on an MvM map. Attack on
// Teufort's maps keep their routes.
bool RenownWantsRoster(bool enabled, bool aotRuntime, bool mvmMap, bool oneWave)
{
    return enabled && !aotRuntime && mvmMap && oneWave;
}

void FormatRenownRosterName(const char[] map, char[] name, int maxlen)
{
    FormatEx(name, maxlen, "%s_renown_roster", map);
}

// The run's mission name for a popfile the game reports: the playlist's
// mission while the Full Roster stands in for it.
void RestoreRenownRosterMissionName(char[] popfile, int maxlen)
{
    if (g_RenownRosterFor[0] == '\0')
    {
        return;
    }
    char roster[RENOWN_MAX_RUN_MISSION];
    FormatRenownRosterName(g_CurrentMap, roster, sizeof(roster));
    if (StrEqual(popfile, roster, false))
    {
        strcopy(popfile, maxlen, g_RenownRosterFor);
    }
}

// The Full Roster for this map, written and ready to load in place of
// `loadName` (the stock mission's file). False: play the stock mission.
bool PrepareRenownRoster(const char[] popfile, const char[] loadName, char[] roster, int maxlen)
{
    roster[0] = '\0';
    g_RenownRosterFor[0] = '\0';
    g_RenownRosterTank = false;
    bool enabled = g_CvarExpRoster != null && g_CvarExpRoster.BoolValue;
    if (!RenownWantsRoster(enabled, g_RenownAotRuntime, IsMvMMap(), RenownPlaysRoster(g_Mode == Mode_Expedition, GetRenownRunObjective())))
    {
        return false;
    }
    if (!ReadRenownRosterMap(loadName))
    {
        LogError("Renown keeps %s for this Expedition: no robot spawns read from it", popfile);
        return false;
    }
    g_RenownRosterTank = WantsRenownRosterTank();
    char name[RENOWN_MAX_RUN_MISSION];
    FormatRenownRosterName(g_CurrentMap, name, sizeof(name));
    if (!WriteRenownRoster(name))
    {
        g_RenownRosterTank = false;
        LogError("Renown keeps %s for this Expedition: %s could not be written", popfile, name);
        return false;
    }
    strcopy(roster, maxlen, name);
    strcopy(g_RenownRosterFor, sizeof(g_RenownRosterFor), popfile);
    // The playlist is applied again with every config: one line per load.
    if (IsRenownRosterLoaded())
    {
        return true;
    }
    LogMessage("Renown wrote the Full Roster for %s: %d batches, %d robots, %s", g_CurrentMap, RENOWN_ROSTER_BATCHES, CountRenownRosterRobots(), g_RenownRosterTank ? "and the Tank" : "no Tank");
    return true;
}

// ---- Reading the stock mission ---------------------------------------------

void ResetRenownRosterMap()
{
    for (int spot = 0; spot < RENOWN_ROSTER_KINDS; spot++)
    {
        g_RenownRosterSpotCount[spot] = 0;
    }
    for (int output = 0; output < sizeof(g_RenownRosterOutputs); output++)
    {
        g_RenownRosterOutputs[output][0] = '\0';
    }
    g_RenownRosterSettingCount = 0;
    g_RenownRosterDepth = 0;
    g_RenownRosterKey[0] = '\0';
    g_RenownRosterWaves = 0;
    g_RenownRosterMissionSpotCount = 0;
    g_RenownRosterMissionSpot = RENOWN_ROSTER_KINDS;
    ResetRenownRosterTankTrack();
}

// True when the mission names at least one place its robots spawn. TF2's
// own files are read too, from its game files.
bool ReadRenownRosterMap(const char[] loadName)
{
    ResetRenownRosterMap();
    if (!ReadRenownRosterFile(loadName))
    {
        return false;
    }
    ReadRenownRosterOtherTrack(loadName);
    return g_RenownRosterSpotCount[RENOWN_ROSTER_MAIN] > 0;
}

bool ReadRenownRosterFile(const char[] loadName)
{
    char path[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", loadName);
    File file = OpenFile(path, "r", true, NULL_STRING);
    if (file == null)
    {
        return false;
    }
    char line[1024];
    while (!file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        ReadRenownRosterLine(line);
    }
    delete file;
    return true;
}

// One line of a KeyValues file: quoted or bare words, braces, // comments.
// #base lines and [$PLATFORM] conditions are skipped.
void ReadRenownRosterLine(const char[] line)
{
    int at = 0;
    while (line[at] == ' ' || line[at] == '\t')
    {
        at++;
    }
    if (line[at] == '#')
    {
        return;
    }
    char token[RENOWN_ROSTER_TOKEN];
    int length = strlen(line);
    while (at < length)
    {
        int c = line[at];
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n')
        {
            at++;
            continue;
        }
        if (c == '/' && line[at + 1] == '/')
        {
            return;
        }
        if (c == '{' || c == '}')
        {
            at++;
            if (c == '{')
            {
                OpenRenownRosterBlock();
            }
            else
            {
                CloseRenownRosterBlock();
            }
            continue;
        }
        int size = 0;
        if (c == '"')
        {
            at++;
            while (at < length && line[at] != '"')
            {
                if (size < sizeof(token) - 1)
                {
                    token[size++] = line[at];
                }
                at++;
            }
            at++;
        }
        else
        {
            while (at < length && line[at] != ' ' && line[at] != '\t' && line[at] != '"' && line[at] != '{' && line[at] != '}' && line[at] != '\r' && line[at] != '\n')
            {
                if (size < sizeof(token) - 1)
                {
                    token[size++] = line[at];
                }
                at++;
            }
        }
        token[size] = '\0';
        if (c != '"' && token[0] == '[' && token[1] == '$')
        {
            continue;
        }
        if (g_RenownRosterKey[0] == '\0')
        {
            strcopy(g_RenownRosterKey, sizeof(g_RenownRosterKey), token);
            if (token[0] == '\0')
            {
                // An empty quoted key: kept as a key all the same.
                strcopy(g_RenownRosterKey, sizeof(g_RenownRosterKey), "\"\"");
            }
            continue;
        }
        OnRenownRosterValue(g_RenownRosterKey, token);
        g_RenownRosterKey[0] = '\0';
    }
}

void OpenRenownRosterBlock()
{
    if (g_RenownRosterDepth < RENOWN_ROSTER_DEPTH)
    {
        strcopy(g_RenownRosterPath[g_RenownRosterDepth], sizeof(g_RenownRosterPath[]), g_RenownRosterKey);
    }
    g_RenownRosterDepth++;
    g_RenownRosterKey[0] = '\0';
    OpenRenownRosterTankBlock();
    if (g_RenownRosterDepth != 2)
    {
        return;
    }
    if (StrEqual(g_RenownRosterPath[1], "Wave", false))
    {
        g_RenownRosterWaves++;
    }
    else if (StrEqual(g_RenownRosterPath[1], "Mission", false))
    {
        g_RenownRosterMissionSpot = RENOWN_ROSTER_KINDS;
        g_RenownRosterMissionSpotCount = 0;
    }
}

void CloseRenownRosterBlock()
{
    g_RenownRosterKey[0] = '\0';
    if (g_RenownRosterDepth == 2 && StrEqual(g_RenownRosterPath[1], "Mission", false) && g_RenownRosterMissionSpot != RENOWN_ROSTER_KINDS)
    {
        for (int spot = 0; spot < g_RenownRosterMissionSpotCount; spot++)
        {
            AddRenownRosterSpot(g_RenownRosterMissionSpot, g_RenownRosterMissionSpots[spot]);
        }
    }
    if (g_RenownRosterDepth > 0)
    {
        g_RenownRosterDepth--;
    }
}

bool IsRenownRosterPath(int depth, const char[] first, const char[] second)
{
    return g_RenownRosterDepth == depth && StrEqual(g_RenownRosterPath[1], first, false) && (second[0] == '\0' || StrEqual(g_RenownRosterPath[2], second, false));
}

void OnRenownRosterValue(const char[] key, const char[] value)
{
    // The Tank's own keys, and nothing else on a second look for its track.
    if (ReadRenownRosterTankValue(key, value))
    {
        return;
    }
    if (g_RenownRosterDepth == 1)
    {
        for (int setting = 0; setting < sizeof(g_RenownRosterSettingKeys); setting++)
        {
            if (StrEqual(key, g_RenownRosterSettingKeys[setting], false) && g_RenownRosterSettingCount < RENOWN_ROSTER_SETTINGS)
            {
                FormatEx(g_RenownRosterSettings[g_RenownRosterSettingCount++], sizeof(g_RenownRosterSettings[]), "%s \"%s\"", g_RenownRosterSettingKeys[setting], value);
            }
        }
        return;
    }
    if (IsRenownRosterPath(3, "Wave", "WaveSpawn") && StrEqual(key, "Where", false))
    {
        AddRenownRosterSpot(RENOWN_ROSTER_MAIN, value);
        return;
    }
    if (g_RenownRosterDepth == 3 && g_RenownRosterWaves == 1 && StrEqual(g_RenownRosterPath[1], "Wave", false))
    {
        for (int output = 0; output < sizeof(g_RenownRosterOutputKeys); output++)
        {
            if (StrEqual(g_RenownRosterPath[2], g_RenownRosterOutputKeys[output], false))
            {
                Format(g_RenownRosterOutputs[output], sizeof(g_RenownRosterOutputs[]), "%s \"%s\" \"%s\"", g_RenownRosterOutputs[output], key, value);
            }
        }
        return;
    }
    if (IsRenownRosterPath(2, "Mission", ""))
    {
        if (StrEqual(key, "Objective", false))
        {
            g_RenownRosterMissionSpot = StrEqual(value, "Sniper", false) ? RENOWN_ROSTER_SNIPER : (StrEqual(value, "Spy", false) ? RENOWN_ROSTER_SPY : RENOWN_ROSTER_KINDS);
        }
        else if (StrEqual(key, "Where", false) && g_RenownRosterMissionSpotCount < RENOWN_ROSTER_SPOTS)
        {
            strcopy(g_RenownRosterMissionSpots[g_RenownRosterMissionSpotCount++], RENOWN_ROSTER_SPOT_LENGTH, value);
        }
    }
}

// A spawn the stock mission uses, once. Main spawns skip the mission spots.
void AddRenownRosterSpot(int kind, const char[] name)
{
    if (name[0] == '\0' || StrContains(name, "\"") != -1 || (kind == RENOWN_ROSTER_MAIN && StrContains(name, "mission", false) != -1))
    {
        return;
    }
    int count = g_RenownRosterSpotCount[kind];
    for (int spot = 0; spot < count; spot++)
    {
        if (StrEqual(g_RenownRosterSpots[kind][spot], name, false))
        {
            return;
        }
    }
    if (count < RENOWN_ROSTER_SPOTS)
    {
        strcopy(g_RenownRosterSpots[kind][count], RENOWN_ROSTER_SPOT_LENGTH, name);
        g_RenownRosterSpotCount[kind] = count + 1;
    }
}

// ---- Writing the Full Roster -----------------------------------------------

// Written beside the file and moved in place: a server that reads it never
// sees half of it.
bool WriteRenownRoster(const char[] name)
{
    char path[PLATFORM_MAX_PATH], temp[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", name);
    ConVar port = FindConVar("hostport");
    FormatEx(temp, sizeof(temp), "%s.%d.tmp", path, port != null ? port.IntValue : 0);
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", FPERM_U_READ | FPERM_U_WRITE | FPERM_U_EXEC | FPERM_G_READ | FPERM_G_EXEC | FPERM_O_READ | FPERM_O_EXEC);
    }
    File file = OpenFile(temp, "w");
    if (file == null)
    {
        return false;
    }
    file.WriteLine("// Written by Renown at map start: the Expedition mission with every robot.");
    file.WriteLine("#base robot_standard.pop");
    file.WriteLine("#base robot_giant.pop");
    file.WriteLine("");
    file.WriteLine("WaveSchedule");
    file.WriteLine("{");
    bool cash;
    for (int setting = 0; setting < g_RenownRosterSettingCount; setting++)
    {
        int stockCash = ReadRenownRosterStartingCurrency(g_RenownRosterSettings[setting]);
        if (stockCash != -1)
        {
            file.WriteLine("\tStartingCurrency %d", RenownRosterStartingCurrency(stockCash));
            cash = true;
            continue;
        }
        file.WriteLine("\t%s", g_RenownRosterSettings[setting]);
    }
    if (!cash)
    {
        file.WriteLine("\tStartingCurrency %d", RenownRosterStartingCurrency(0));
    }
    WriteRenownRosterMissions(file);
    for (int batch = 1; batch <= RENOWN_ROSTER_BATCHES; batch++)
    {
        WriteRenownRosterBatch(file, batch);
    }
    file.WriteLine("}");
    delete file;
    if (RenameFile(path, temp))
    {
        return true;
    }
    // Windows does not move a file onto another.
    DeleteFile(path);
    if (RenameFile(path, temp))
    {
        return true;
    }
    DeleteFile(temp);
    return false;
}

void WriteRenownRosterOutputs(File file)
{
    for (int output = 0; output < sizeof(g_RenownRosterOutputs); output++)
    {
        if (g_RenownRosterOutputs[output][0] != '\0')
        {
            file.WriteLine("\t\t%s {%s }", g_RenownRosterOutputKeys[output], g_RenownRosterOutputs[output]);
        }
    }
}

// The spots of one kind; a mission without its own spots uses the main ones.
void WriteRenownRosterSpots(File file, int kind, const char[] indent)
{
    int from = g_RenownRosterSpotCount[kind] > 0 ? kind : RENOWN_ROSTER_MAIN;
    for (int spot = 0; spot < g_RenownRosterSpotCount[from]; spot++)
    {
        file.WriteLine("%sWhere \"%s\"", indent, g_RenownRosterSpots[from][spot]);
    }
}

#include "renown/exp_roster_tank.inc"
#include "renown/exp_roster_bots.inc"
