#if defined _RENOWN_PLAYER_MISSION_POP_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYER_MISSION_POP_INCLUDED

// A Mission workshop mission's names and its population file
// (renowntf/renown#360). When one is loaded is player_mission.inc's.
//
// The API writes the file from the shared mission's checked data
// (renderPlayerMissionServerPopfile in game-data) and starts it with
//
//   // renown-workshop v1 <mission id> <map> <waves>
//
// No text of the maker's is in it, and none is in the file's name: that is
// <map>_workshop_<mission id>.pop. Included from gauntlet.inc, whose brace
// check it uses (gauntlet_mission_pop.inc).

// A mission's id and an order's are twelve small letters and digits.
#define RENOWN_PLAYER_MISSION_ID_LENGTH 12
#define RENOWN_PLAYER_MISSION_MARK "_workshop_"
#define RENOWN_PLAYER_MISSION_MARK_LENGTH 10
#define RENOWN_PLAYER_MISSION_HEADER "// renown-workshop "
#define RENOWN_PLAYER_MISSION_TEMP "renown_workshop."
// Files older than this many seconds are removed at map start. Other servers
// can share the folder, and TF2 reads the file again after a lost wave.
#define RENOWN_PLAYER_MISSION_KEEP 86400

// ---- Rules, no game state (player_mission_tests.inc) -------------------------

bool IsRenownPlayerMissionId(const char[] id)
{
    if (strlen(id) != RENOWN_PLAYER_MISSION_ID_LENGTH)
    {
        return false;
    }
    for (int index = 0; index < RENOWN_PLAYER_MISSION_ID_LENGTH; index++)
    {
        if (!((id[index] >= 'a' && id[index] <= 'z') || (id[index] >= '0' && id[index] <= '9')))
        {
            return false;
        }
    }
    return true;
}

// The missions play on maps from the maps folder only.
bool IsRenownPlayerMissionMapName(const char[] map)
{
    return IsRenownSafeMapName(map) && FindCharInString(map, '/') == -1 && strlen(map) < 64;
}

void FormatRenownPlayerMissionName(const char[] map, const char[] id, char[] name, int maxlen)
{
    FormatEx(name, maxlen, "%s%s%s", map, RENOWN_PLAYER_MISSION_MARK, id);
    LowercaseRenownString(name);
}

// Whether a mission's name is a workshop mission's.
bool IsRenownPlayerMissionName(const char[] name)
{
    int at = strlen(name) - RENOWN_PLAYER_MISSION_MARK_LENGTH - RENOWN_PLAYER_MISSION_ID_LENGTH;
    return at >= 1
        && strncmp(name[at], RENOWN_PLAYER_MISSION_MARK, RENOWN_PLAYER_MISSION_MARK_LENGTH) == 0
        && IsRenownPlayerMissionId(name[at + RENOWN_PLAYER_MISSION_MARK_LENGTH]);
}

// The file's first line. False when it is not a version this plugin knows.
bool ReadRenownPlayerMissionHeader(const char[] line, char[] id, int idLength, char[] map, int mapLength, int &waves)
{
    char text[192], parts[7][64];
    strcopy(text, sizeof(text), line);
    TrimString(text);
    if (ExplodeString(text, " ", parts, sizeof(parts), sizeof(parts[])) != 6)
    {
        return false;
    }
    if (!StrEqual(parts[0], "//") || !StrEqual(parts[1], "renown-workshop") || !StrEqual(parts[2], "v1") || !IsRenownPlayerMissionId(parts[3]))
    {
        return false;
    }
    strcopy(id, idLength, parts[3]);
    strcopy(map, mapLength, parts[4]);
    waves = StringToInt(parts[5]);
    return map[0] != '\0' && waves > 0;
}

// A line the generator never writes: another comment, or a #base other than
// TF2's two robot files.
bool IsRenownPlayerMissionLineForeign(const char[] text)
{
    char line[256];
    strcopy(line, sizeof(line), text);
    TrimString(line);
    if (StrContains(line, "//") != -1)
    {
        return true;
    }
    return line[0] == '#' && !StrEqual(line, "#base robot_standard.pop") && !StrEqual(line, "#base robot_giant.pop");
}

// ---- Files ------------------------------------------------------------------

// The whole file: this mission on this map, only lines the generator writes,
// its braces closed, and as many waves as its first line says.
bool CheckRenownPlayerMissionFile(const char[] path, const char[] id, const char[] map, int &waves)
{
    waves = 0;
    File file = OpenFile(path, "r");
    if (file == null)
    {
        return false;
    }
    char line[1024], madeId[64], madeFor[64];
    bool known = file.ReadLine(line, sizeof(line))
        && ReadRenownPlayerMissionHeader(line, madeId, sizeof(madeId), madeFor, sizeof(madeFor), waves)
        && StrEqual(madeId, id)
        && StrEqual(madeFor, map, false);
    RenownGauntletPopCheck check;
    while (known && !file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        known = !IsRenownPlayerMissionLineForeign(line);
        ReadRenownGauntletMissionLine(check, line);
    }
    delete file;
    return known && IsRenownGauntletMissionWhole(check, waves);
}

// Where a download goes until it is checked.
void FormatRenownPlayerMissionTemp(int serial, char[] path, int maxlen)
{
    ConVar port = FindConVar("hostport");
    FormatEx(path, maxlen, "scripts/population/%s%d.%d.tmp", RENOWN_PLAYER_MISSION_TEMP, port != null ? port.IntValue : 0, serial);
}

// A file this plugin wrote, by its name: a workshop mission, or a download
// that was never taken.
bool IsRenownPlayerMissionFile(const char[] entry)
{
    char name[PLATFORM_MAX_PATH];
    strcopy(name, sizeof(name), entry);
    int end = strlen(name) - 4;
    if (end < 1)
    {
        return false;
    }
    if (StrEqual(name[end], ".tmp", false))
    {
        return strncmp(name, RENOWN_PLAYER_MISSION_TEMP, strlen(RENOWN_PLAYER_MISSION_TEMP)) == 0;
    }
    if (!StrEqual(name[end], ".pop", false))
    {
        return false;
    }
    name[end] = '\0';
    return IsRenownPlayerMissionName(name);
}

// A mission someone else made can have a name like ours: only a file Renown
// wrote is removed.
bool IsRenownPlayerMissionOurs(const char[] path)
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
    bool ours = file.ReadLine(line, sizeof(line)) && StrContains(line, RENOWN_PLAYER_MISSION_HEADER) == 0;
    delete file;
    return ours;
}

// Old runs' missions, except the one named `keep` (without ".pop").
void RemoveOldRenownPlayerMissions(const char[] keep)
{
    DirectoryListing folder = OpenDirectory("scripts/population");
    if (folder == null)
    {
        return;
    }
    char entry[PLATFORM_MAX_PATH], path[PLATFORM_MAX_PATH], kept[PLATFORM_MAX_PATH];
    FormatEx(kept, sizeof(kept), "%s.pop", keep);
    FileType type;
    int before = GetTime() - RENOWN_PLAYER_MISSION_KEEP;
    while (folder.GetNext(entry, sizeof(entry), type))
    {
        if (type != FileType_File || !IsRenownPlayerMissionFile(entry) || StrEqual(entry, kept, false))
        {
            continue;
        }
        FormatEx(path, sizeof(path), "scripts/population/%s", entry);
        if (GetFileTime(path, FileTime_LastChange) < before && IsRenownPlayerMissionOurs(path))
        {
            DeleteFile(path);
        }
    }
    delete folder;
}
