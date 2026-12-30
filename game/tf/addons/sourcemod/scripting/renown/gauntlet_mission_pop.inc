#if defined _RENOWN_GAUNTLET_MISSION_POP_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_MISSION_POP_INCLUDED

// Gauntlet: a generated mission's name, seed and population file. When one is
// asked for and loaded is gauntlet_mission.inc's. Included from gauntlet.inc.

#define RENOWN_GAUNTLET_SEED_LENGTH 8
#define RENOWN_GAUNTLET_SEED_CHARS "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
#define RENOWN_GAUNTLET_MISSION_MARK "_gauntlet_"
#define RENOWN_GAUNTLET_MISSION_MARK_LENGTH 10
#define RENOWN_GAUNTLET_MISSION_HEADER "// renown-gauntlet "
#define RENOWN_GAUNTLET_MISSION_TEMP "renown_gauntlet."
// Generated files older than this many seconds are removed at map start.
// Other servers can share the folder, and TF2 reads the file again after a
// lost wave.
#define RENOWN_GAUNTLET_MISSION_KEEP 86400

// What was read of a population file so far.
enum struct RenownGauntletPopCheck
{
    int depth;
    int waves;
    bool schedule;
    bool closed;
    bool broken;
}

// ---- Rules, no game state (gauntlet_mission_tests.inc) -----------------------

// Eight of the seed characters, in capitals.
bool IsRenownGauntletSeed(const char[] seed)
{
    if (strlen(seed) != RENOWN_GAUNTLET_SEED_LENGTH)
    {
        return false;
    }
    for (int index = 0; index < RENOWN_GAUNTLET_SEED_LENGTH; index++)
    {
        if (FindCharInString(RENOWN_GAUNTLET_SEED_CHARS, seed[index]) == -1)
        {
            return false;
        }
    }
    return true;
}

// XXXX-XXXX, as on the site.
void FormatRenownGauntletSeed(const char[] seed, char[] text, int maxlen)
{
    char first[RENOWN_GAUNTLET_SEED_LENGTH / 2 + 1];
    strcopy(first, sizeof(first), seed);
    FormatEx(text, maxlen, "%s-%s", first, seed[RENOWN_GAUNTLET_SEED_LENGTH / 2]);
}

void FormatRenownGauntletMissionName(const char[] map, const char[] seed, char[] name, int maxlen)
{
    FormatEx(name, maxlen, "%s%s%s", map, RENOWN_GAUNTLET_MISSION_MARK, seed);
    LowercaseRenownString(name);
}

// The seed in a generated mission's name, in capitals. Answers where the
// map's own name ends, or -1 for any other mission.
int ReadRenownGauntletMissionName(const char[] name, char[] seed, int maxlen)
{
    seed[0] = '\0';
    int at = strlen(name) - RENOWN_GAUNTLET_MISSION_MARK_LENGTH - RENOWN_GAUNTLET_SEED_LENGTH;
    if (at < 1 || strncmp(name[at], RENOWN_GAUNTLET_MISSION_MARK, RENOWN_GAUNTLET_MISSION_MARK_LENGTH, false) != 0)
    {
        return -1;
    }
    strcopy(seed, maxlen, name[at + RENOWN_GAUNTLET_MISSION_MARK_LENGTH]);
    for (int index = 0; seed[index] != '\0'; index++)
    {
        seed[index] = CharToUpper(seed[index]);
    }
    if (!IsRenownGauntletSeed(seed))
    {
        seed[0] = '\0';
        return -1;
    }
    return at;
}

// The file's first line. False when it is not a version this plugin knows.
bool ReadRenownGauntletMissionHeader(const char[] line, char[] seed, int seedLength, char[] map, int mapLength, int &waves)
{
    char text[192], parts[7][64];
    strcopy(text, sizeof(text), line);
    TrimString(text);
    if (ExplodeString(text, " ", parts, sizeof(parts), sizeof(parts[])) != 6)
    {
        return false;
    }
    if (!StrEqual(parts[0], "//") || !StrEqual(parts[1], "renown-gauntlet") || !StrEqual(parts[2], "v1") || !IsRenownGauntletSeed(parts[3]))
    {
        return false;
    }
    strcopy(seed, seedLength, parts[3]);
    strcopy(map, mapLength, parts[4]);
    waves = StringToInt(parts[5]);
    return map[0] != '\0' && waves > 0;
}

// One more line of the file: braces, the schedule and its waves. The
// generator writes every brace on its own line.
void ReadRenownGauntletMissionLine(RenownGauntletPopCheck check, const char[] text)
{
    char line[256];
    strcopy(line, sizeof(line), text);
    TrimString(line);
    if (line[0] == '\0' || strncmp(line, "//", 2) == 0 || strncmp(line, "#base ", 6) == 0)
    {
        return;
    }
    if (check.closed)
    {
        // Something after the end.
        check.broken = true;
        return;
    }
    if (StrEqual(line, "{"))
    {
        check.broken = check.broken || !check.schedule;
        check.depth++;
        return;
    }
    if (StrEqual(line, "}"))
    {
        check.depth--;
        check.broken = check.broken || check.depth < 0;
        check.closed = check.depth <= 0;
        return;
    }
    if (check.depth == 0)
    {
        check.broken = check.broken || check.schedule || !StrEqual(line, "WaveSchedule");
        check.schedule = true;
        return;
    }
    if (check.depth == 1 && StrEqual(line, "Wave"))
    {
        check.waves++;
    }
}

bool IsRenownGauntletMissionWhole(RenownGauntletPopCheck check, int waves)
{
    return check.schedule && check.closed && !check.broken && check.waves == waves;
}

// ---- Files ------------------------------------------------------------------

// The whole file: made for this map, its braces closed, and as many waves as
// its first line says.
bool CheckRenownGauntletMissionFile(const char[] path, const char[] map, char[] seed, int maxlen)
{
    File file = OpenFile(path, "r");
    if (file == null)
    {
        return false;
    }
    char line[1024], madeFor[64];
    int waves;
    bool known = file.ReadLine(line, sizeof(line)) && ReadRenownGauntletMissionHeader(line, seed, maxlen, madeFor, sizeof(madeFor), waves) && StrEqual(madeFor, map, false);
    RenownGauntletPopCheck check;
    while (known && !file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        ReadRenownGauntletMissionLine(check, line);
    }
    delete file;
    return known && IsRenownGauntletMissionWhole(check, waves);
}

// Where a download goes until it is checked.
void FormatRenownGauntletMissionTemp(int serial, char[] path, int maxlen)
{
    ConVar port = FindConVar("hostport");
    FormatEx(path, maxlen, "scripts/population/%s%d.%d.tmp", RENOWN_GAUNTLET_MISSION_TEMP, port != null ? port.IntValue : 0, serial);
}

bool MoveRenownGauntletMission(const char[] temp, const char[] name)
{
    char path[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", name);
    if (RenameFile(path, temp))
    {
        return true;
    }
    // Windows does not move a file onto another.
    return FileExists(path) && DeleteFile(path) && RenameFile(path, temp);
}

// A file this plugin made, by its name: a generated mission, its copy for the
// Bot Multiplier, or a download that was never taken. `name` is the mission's.
bool IsRenownGauntletMissionFile(const char[] entry, char[] name, int maxlen)
{
    strcopy(name, maxlen, entry);
    int end = strlen(name) - 4;
    if (end < 1)
    {
        return false;
    }
    if (StrEqual(name[end], ".tmp", false))
    {
        return strncmp(name, RENOWN_GAUNTLET_MISSION_TEMP, strlen(RENOWN_GAUNTLET_MISSION_TEMP)) == 0;
    }
    if (!StrEqual(name[end], ".pop", false))
    {
        return false;
    }
    name[end] = '\0';
    StripRenownBotsName(name);
    char seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    return ReadRenownGauntletMissionName(name, seed, sizeof(seed)) != -1;
}

// A mission someone else made can have a name like ours: only a file Renown
// wrote is removed.
bool IsRenownGauntletMissionOurs(const char[] path)
{
    if (StrContains(path, ".tmp", false) != -1)
    {
        return true;
    }
    File file = OpenFile(path, "r");
    if (file == null)
    {
        return false;
    }
    char line[192];
    bool ours = file.ReadLine(line, sizeof(line)) && (StrContains(line, RENOWN_GAUNTLET_MISSION_HEADER) == 0 || StrContains(line, "// Written by Renown ") == 0);
    delete file;
    return ours;
}

// Old runs' missions, except the one that is loaded.
void RemoveOldRenownGauntletMissions(const char[] loaded)
{
    DirectoryListing folder = OpenDirectory("scripts/population");
    if (folder == null)
    {
        return;
    }
    char entry[PLATFORM_MAX_PATH], name[PLATFORM_MAX_PATH], path[PLATFORM_MAX_PATH];
    FileType type;
    int removed;
    int before = GetTime() - RENOWN_GAUNTLET_MISSION_KEEP;
    while (folder.GetNext(entry, sizeof(entry), type))
    {
        if (type != FileType_File || !IsRenownGauntletMissionFile(entry, name, sizeof(name)) || StrEqual(name, loaded, false))
        {
            continue;
        }
        FormatEx(path, sizeof(path), "scripts/population/%s", entry);
        if (GetFileTime(path, FileTime_LastChange) < before && IsRenownGauntletMissionOurs(path) && DeleteFile(path))
        {
            removed++;
        }
    }
    delete folder;
    if (removed > 0)
    {
        LogMessage("Renown removed %d old generated Gauntlet missions", removed);
    }
}
