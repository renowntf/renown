#if defined _RENOWN_BOT_MULTIPLIER_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_MULTIPLIER_INCLUDED

// The Bot Multiplier: "2x Bots" to "10x Bots" send that many times the robots
// (#197). Before the mission loads, the plugin writes a copy of its population
// file with higher counts (bot_multiplier_pop.inc) and loads the copy, as the
// Full Roster does:
//   scripts/population/<mission's file>_renown_bots<level>x.pop
// The mission's own file is never changed. TF2 counts the wave bar, splits
// the wave's cash and ends the wave from the file it read, so all three fit
// the new counts, and no server memory is touched. The run keeps the
// mission's name everywhere it is reported (StripRenownBotsName).
//
// The level is no entry of the modifier list: the nine levels would not fit
// in its bits. It sits as a number above them, in the same integer.

#define RENOWN_BOTS_MIN 2
#define RENOWN_BOTS_MAX 10
#define RENOWN_BOTS_SHIFT 27
#define RENOWN_BOTS_MASK (15 << RENOWN_BOTS_SHIFT)
#define RENOWN_BOTS_SUFFIX "_renown_bots"

#if RENOWN_MODIFIER_COUNT > RENOWN_BOTS_SHIFT
    #error The modifier list grew into the bits of the Bot Multiplier level
#endif

ConVar g_CvarBots;
ConVar g_CvarBotsMaxWave;
// The level the playlist's mission was loaded at; 1 is the mission as it is.
int g_RenownBotsRun = 1;

void InitRenownBotMultiplier()
{
    g_CvarBots = CreateConVar("renown_bot_multiplier", "1", "The 2x to 10x Bots modifiers can be picked for this server (1), or missions always keep their own robot counts (0)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarBotsMaxWave = CreateConVar("renown_bot_multiplier_max_wave", "2500", "Most robots one wave may have with a Bot Multiplier; a level that needs more steps down. TF2's wave bar holds 32767", FCVAR_NOTIFY, true, 1.0, true, 32767.0);
#if defined RENOWN_TESTS
    RegServerCmd("sm_renown_test_bots", Command_RenownTestBots, "Test build: load the running mission with <2-10> times the robots, or 1 for its own counts");
#endif
}

void ResetRenownBotMultiplier()
{
    g_RenownBotsRun = 1;
    ResetRenownWaveCounts();
}

bool IsRenownBotMultiplierOn()
{
    return g_CvarBots != null && g_CvarBots.BoolValue;
}

// ---- The level among the modifiers -----------------------------------------

// The level in a set of modifiers; 1 without one.
int RenownBotsLevel(int bits)
{
    int level = (bits & RENOWN_BOTS_MASK) >> RENOWN_BOTS_SHIFT;
    return level >= RENOWN_BOTS_MIN && level <= RENOWN_BOTS_MAX ? level : 1;
}

int WithRenownBotsLevel(int bits, int level)
{
    int others = bits & ~RENOWN_BOTS_MASK;
    return level >= RENOWN_BOTS_MIN && level <= RENOWN_BOTS_MAX ? others | (level << RENOWN_BOTS_SHIFT) : others;
}

void FormatRenownBotsId(int level, char[] id, int maxlen)
{
    FormatEx(id, maxlen, "bots_%dx", level);
}

void FormatRenownBotsLabel(int level, char[] label, int maxlen)
{
    FormatEx(label, maxlen, "%dx Bots", level);
}

void FormatRenownBotsDescription(int level, char[] text, int maxlen)
{
    FormatEx(text, maxlen, "%dx the robots over a longer wave, for the same cash", level);
}

// The level an id like "bots_3x" names, or 0.
int FindRenownBotsLevel(const char[] id)
{
    char known[16];
    for (int level = RENOWN_BOTS_MIN; level <= RENOWN_BOTS_MAX; level++)
    {
        FormatRenownBotsId(level, known, sizeof(known));
        if (StrEqual(id, known, false))
        {
            return level;
        }
    }
    return 0;
}

// The levels this server runs, after the other modifiers in the playlist
// request: the API names none of them to a server that does not list them.
void AppendRenownBotsIds(char[] list, int maxlen)
{
    if (!IsRenownBotMultiplierOn())
    {
        return;
    }
    char id[16];
    for (int level = RENOWN_BOTS_MIN; level <= RENOWN_BOTS_MAX; level++)
    {
        FormatRenownBotsId(level, id, sizeof(id));
        Format(list, maxlen, "%s%s%s", list, list[0] != '\0' ? "," : "", id);
    }
}

// The level's line for !playlist and the notice. False without a level.
bool SayRenownBotsLine(int client, bool asCommand)
{
    int level = RenownBotsLevel(g_RenownModifierBits);
    if (level < RENOWN_BOTS_MIN)
    {
        return false;
    }
    char label[16], text[96];
    FormatRenownBotsLabel(level, label, sizeof(label));
    FormatRenownBotsDescription(level, text, sizeof(text));
    RenownSay(client, asCommand, "{value}%s{reset}: %s", label, text);
    return true;
}

// The same line on the playlist panel (menu.inc).
bool DrawRenownBotsLine(Panel panel)
{
    int level = RenownBotsLevel(g_RenownModifierBits);
    if (level < RENOWN_BOTS_MIN)
    {
        return false;
    }
    char label[16], text[96];
    FormatRenownBotsLabel(level, label, sizeof(label));
    FormatRenownBotsDescription(level, text, sizeof(text));
    DrawRenownPanelLine(panel, "%s: %s", label, text);
    return true;
}

// ---- The scaled file's name ------------------------------------------------

void FormatRenownBotsName(const char[] loadName, int level, char[] name, int maxlen)
{
    FormatEx(name, maxlen, "%s%s%dx", loadName, RENOWN_BOTS_SUFFIX, level);
}

// Takes the level off a population file's name: the mission's own name stays.
// Returns the level, 1 for a file the plugin did not scale.
int StripRenownBotsName(char[] name)
{
    int at = StrContains(name, RENOWN_BOTS_SUFFIX, false);
    if (at == -1)
    {
        return 1;
    }
    int level = StringToInt(name[at + strlen(RENOWN_BOTS_SUFFIX)]);
    name[at] = '\0';
    return level >= RENOWN_BOTS_MIN && level <= RENOWN_BOTS_MAX ? level : 1;
}

// The level of the population file TF2 has loaded. It is in the file's name,
// so a plugin reload in the middle of a mission still knows it.
int GetRenownLoadedBots()
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_iszMvMPopfileName"))
    {
        return 1;
    }
    char loaded[PLATFORM_MAX_PATH];
    GetEntPropString(objective, Prop_Send, "m_iszMvMPopfileName", loaded, sizeof(loaded));
    NormalizeRenownPopfile(loaded, sizeof(loaded));
    return StripRenownBotsName(loaded);
}

// For a mission that starts over (modes.inc): the loaded level's file again.
void KeepRenownLoadedBots(char[] file, int maxlen)
{
    int level = GetRenownLoadedBots();
    if (level < RENOWN_BOTS_MIN)
    {
        return;
    }
    char scaled[PLATFORM_MAX_PATH];
    FormatRenownBotsName(file, level, scaled, sizeof(scaled));
    if (strlen(scaled) < maxlen && IsRenownMissionFilePresent(scaled))
    {
        strcopy(file, maxlen, scaled);
    }
}

// ---- Loading a mission at a level ------------------------------------------

// Turns `file`, the population file the playlist loads, into its copy with
// `wanted` times the robots. Returns the level the mission really gets: lower
// when a wave would be too big, 1 when this mission keeps its own counts.
// `same` is true when TF2 already runs this mission, at the level `loaded`.
int PrepareRenownBots(char[] file, int maxlen, int wanted, bool same, int loaded)
{
    if (wanted < RENOWN_BOTS_MIN)
    {
        return 1;
    }
    // aot.smx loads Attack on Teufort's missions by their own names.
    if (!IsRenownBotMultiplierOn() || g_RenownAotRuntime || !IsMvMMap())
    {
        LogMessage("Renown Bot Multiplier: %s keeps its own robot counts, %dx Bots does not run on this server or map", file, wanted);
        return 1;
    }
    int level = PlanRenownBots(file, wanted, g_CvarBotsMaxWave.IntValue);
    char scaled[PLATFORM_MAX_PATH];
    FormatRenownBotsName(file, level, scaled, sizeof(scaled));
    if (level < RENOWN_BOTS_MIN || strlen(scaled) >= maxlen)
    {
        LogMessage("Renown Bot Multiplier: %s keeps its own robot counts, no level from %dx down fits it", file, wanted);
        FreeRenownBotsPlan();
        return 1;
    }
    // The playlist is applied again with every config: no new file then.
    if (same && level == loaded)
    {
        FreeRenownBotsPlan();
        strcopy(file, maxlen, scaled);
        return level;
    }
    bool written = WriteRenownBotsFile(file, scaled, level);
    int before = SumRenownBotsPlan(1);
    int after = SumRenownBotsPlan(level);
    int waves = CountRenownBotsPlanWaves();
    FreeRenownBotsPlan();
    if (!written)
    {
        LogError("Renown Bot Multiplier: %s keeps its own robot counts, %s could not be written", file, scaled);
        return 1;
    }
    LogMessage("Renown Bot Multiplier: wrote %s, %dx Bots (%dx asked), %d waves, %d robots instead of %d, the same cash", scaled, level, wanted, waves, after, before);
    strcopy(file, maxlen, scaled);
    return level;
}

// The modifiers of an answer with the level its mission really runs at, so
// players never read about robots that do not come.
int RenownBitsWithLoadedBots(int bits)
{
    return WithRenownBotsLevel(bits, g_RenownBotsRun);
}

// Reading a mission and its new numbers.
#include "renown/bot_multiplier_pop.inc"

// ---- Writing ---------------------------------------------------------------

// Written beside the file and moved in place: a server that reads it never
// sees half of it. After PlanRenownBots, for the same mission.
bool WriteRenownBotsFile(const char[] loadName, const char[] scaled, int level)
{
    char path[PLATFORM_MAX_PATH], temp[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", scaled);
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
    file.WriteLine("// Written by Renown before the mission loads: %s with %dx the robots.", loadName, level);
    g_RenownBotsReadLevel = level;
    bool whole = ReadRenownBotsFile(loadName, RENOWN_BOTS_READ_WRITE, file);
    delete file;
    if (whole && RenameFile(path, temp))
    {
        return true;
    }
    if (whole)
    {
        // Windows does not move a file onto another.
        DeleteFile(path);
        if (RenameFile(path, temp))
        {
            return true;
        }
    }
    DeleteFile(temp);
    return false;
}

// Robots planned and spawned per wave, and the server's tick rate.
#include "renown/wave_counts.inc"
