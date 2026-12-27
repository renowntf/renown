#if defined _RENOWN_BOT_MULTIPLIER_POP_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_MULTIPLIER_POP_INCLUDED

// The Bot Multiplier's population file. Included from bot_multiplier.inc.
//
// The copy is the mission's own file, word for word, but for two numbers of
// each group of robots (WaveSpawn):
//   - TotalCount, times the level
//   - MaxActive, never more than the group had on the field before: TF2 sends
//     the rest as robots go down, so the wave gets longer, not fuller
// Left alone, by the rules of tools/mission-waves.ts (the API picks the level
// with its numbers):
//   - Tanks, and groups with a boss (UseBossHealthBar, in the robot or in the
//     template it is made from)
//   - endless Support, which already comes for as long as the wave runs.
//     Limited Support has a number and is multiplied
//   - Mission blocks: Sentry Busters, Spies, Snipers and Engineers follow
//     their own timers
//   - TotalCurrency: TF2 splits it over the robots of the group, so a wave
//     pays the same and each robot drops less
// Names and waits stay, so a group that waits for another one's last spawn or
// death (WaitForAllSpawned, WaitForAllDead) waits for all of its robots.

#define RENOWN_BOTS_DEPTH 12
#define RENOWN_BOTS_WORD 96
#define RENOWN_BOTS_LINE 2048
// The mission and the #base files behind it.
#define RENOWN_BOTS_FILES 16
#define RENOWN_BOTS_TEMPLATE_DEPTH 8

// What a read of the file is for.
#define RENOWN_BOTS_READ_TEMPLATES 0
#define RENOWN_BOTS_READ_COUNTS 1
#define RENOWN_BOTS_READ_WRITE 2

// One WaveSpawn in g_RenownBotsSpawns.
#define RENOWN_BOTS_SPAWN_WAVE 0
#define RENOWN_BOTS_SPAWN_TOTAL 1
#define RENOWN_BOTS_SPAWN_ACTIVE 2 // -1 when the file has none
#define RENOWN_BOTS_SPAWN_AT_ONCE 3 // SpawnCount
#define RENOWN_BOTS_SPAWN_BOSS 4 // a Tank or a boss
#define RENOWN_BOTS_SPAWN_ENDLESS 5 // Support without a number
#define RENOWN_BOTS_SPAWN_FIELDS 6

ArrayList g_RenownBotsSpawns;
ArrayList g_RenownBotsFiles;
StringMap g_RenownBotsBosses; // template with the boss health bar
StringMap g_RenownBotsParents; // template -> the template it is made from

// The reader's place in the file.
int g_RenownBotsRead;
int g_RenownBotsReadLevel;
char g_RenownBotsPath[RENOWN_BOTS_DEPTH][RENOWN_BOTS_WORD];
int g_RenownBotsPathDepth;
char g_RenownBotsKey[RENOWN_BOTS_WORD];
int g_RenownBotsWave;
int g_RenownBotsSpawn;
char g_RenownBotsLine[RENOWN_BOTS_LINE];
// The line with its new numbers, a little longer than the one read.
char g_RenownBotsOut[RENOWN_BOTS_LINE * 2];
int g_RenownBotsOutLength;

// ---- The plan --------------------------------------------------------------

void FreeRenownBotsPlan()
{
    delete g_RenownBotsSpawns;
    delete g_RenownBotsFiles;
    delete g_RenownBotsBosses;
    delete g_RenownBotsParents;
}

// Reads the mission's groups and returns the highest level, `wanted` at most,
// that keeps every wave at `most` robots or fewer; 1 when there is none.
// FreeRenownBotsPlan closes what it leaves open for the writer.
int PlanRenownBots(const char[] loadName, int wanted, int most)
{
    FreeRenownBotsPlan();
    g_RenownBotsSpawns = new ArrayList(RENOWN_BOTS_SPAWN_FIELDS);
    g_RenownBotsFiles = new ArrayList(ByteCountToCells(PLATFORM_MAX_PATH));
    g_RenownBotsBosses = new StringMap();
    g_RenownBotsParents = new StringMap();
    g_RenownBotsFiles.PushString(loadName);
    for (int index = 0; index < g_RenownBotsFiles.Length && index < RENOWN_BOTS_FILES; index++)
    {
        char file[PLATFORM_MAX_PATH];
        g_RenownBotsFiles.GetString(index, file, sizeof(file));
        ReadRenownBotsFile(file, RENOWN_BOTS_READ_TEMPLATES, null);
    }
    if (!ReadRenownBotsFile(loadName, RENOWN_BOTS_READ_COUNTS, null))
    {
        return 1;
    }
    int level = wanted;
    while (level > 1 && !RenownBotsPlanFits(level, most))
    {
        level--;
    }
    return level;
}

bool IsRenownBotsSpawnMultiplied(int spawn)
{
    return g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_TOTAL) > 0
        && g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_BOSS) == 0
        && g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_ENDLESS) == 0;
}

// Something to multiply, and no wave with multiplied robots over the limit.
bool RenownBotsPlanFits(int level, int most)
{
    int wave, robots;
    bool any, multiplied;
    for (int spawn = 0; spawn < g_RenownBotsSpawns.Length; spawn++)
    {
        if (g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_WAVE) != wave)
        {
            wave = g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_WAVE);
            robots = 0;
            multiplied = false;
        }
        if (g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_ENDLESS) != 0)
        {
            continue;
        }
        bool more = IsRenownBotsSpawnMultiplied(spawn);
        robots += g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_TOTAL) * (more ? level : 1);
        multiplied = multiplied || more;
        any = any || more;
        if (multiplied && robots > most)
        {
            return false;
        }
    }
    return any;
}

// Every robot and Tank of the mission at a level, endless Support aside.
int SumRenownBotsPlan(int level)
{
    int robots;
    for (int spawn = 0; spawn < g_RenownBotsSpawns.Length; spawn++)
    {
        if (g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_ENDLESS) == 0)
        {
            robots += g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_TOTAL) * (IsRenownBotsSpawnMultiplied(spawn) ? level : 1);
        }
    }
    return robots;
}

int CountRenownBotsPlanWaves()
{
    int groups = g_RenownBotsSpawns.Length;
    return groups > 0 ? g_RenownBotsSpawns.Get(groups - 1, RENOWN_BOTS_SPAWN_WAVE) : 0;
}

// The pure rule: how many of a group may be on the field at once. Without a
// MaxActive (-1) all of it could be, before the level. TF2 waits for room for
// one whole spawn, so it is never less than that.
int RenownBotsMaxActive(int active, int total, int atOnce)
{
    int most = active > 0 && active < total ? active : total;
    return most < atOnce ? atOnce : most;
}

int GetRenownBotsSpawnMaxActive(int spawn)
{
    return RenownBotsMaxActive(g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_ACTIVE), g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_TOTAL), g_RenownBotsSpawns.Get(spawn, RENOWN_BOTS_SPAWN_AT_ONCE));
}

// ---- Reading ---------------------------------------------------------------

// TF2's own missions are read too, from its game files. With `to`, every line
// is written there again with the level's numbers.
bool ReadRenownBotsFile(const char[] loadName, int purpose, File to)
{
    char path[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", loadName);
    File file = OpenFile(path, "r", true, NULL_STRING);
    if (file == null)
    {
        return false;
    }
    g_RenownBotsRead = purpose;
    g_RenownBotsPathDepth = 0;
    g_RenownBotsKey[0] = '\0';
    g_RenownBotsWave = 0;
    g_RenownBotsSpawn = -1;
    bool whole = true;
    while (!file.EndOfFile() && file.ReadLine(g_RenownBotsLine, sizeof(g_RenownBotsLine)))
    {
        int length = strlen(g_RenownBotsLine);
        if (length >= sizeof(g_RenownBotsLine) - 1)
        {
            // Cut in two, a number could be too.
            whole = false;
            break;
        }
        ReadRenownBotsLine(g_RenownBotsLine, length);
        if (to != null)
        {
            to.WriteString(g_RenownBotsOut, false);
        }
    }
    delete file;
    return whole;
}

void CopyRenownBotsText(const char[] text, int from, int to)
{
    for (int at = from; at < to && g_RenownBotsOutLength < sizeof(g_RenownBotsOut) - 1; at++)
    {
        g_RenownBotsOut[g_RenownBotsOutLength++] = text[at];
    }
    g_RenownBotsOut[g_RenownBotsOutLength] = '\0';
}

// One line of a KeyValues file: quoted or bare words, braces, // comments and
// [$PLATFORM] conditions. The line with its new numbers is left in
// g_RenownBotsOut.
void ReadRenownBotsLine(const char[] line, int length)
{
    g_RenownBotsOutLength = 0;
    g_RenownBotsOut[0] = '\0';
    char word[RENOWN_BOTS_WORD], number[24];
    int at = 0;
    int copied = 0;
    while (at < length)
    {
        int c = line[at];
        if (c <= ' ')
        {
            at++;
            continue;
        }
        if (c == '/' && line[at + 1] == '/')
        {
            break;
        }
        if (c == '}')
        {
            at++;
            CloseRenownBotsBlock();
            continue;
        }
        if (c == '{')
        {
            at++;
            int most = OpenRenownBotsBlock();
            if (most > 0)
            {
                CopyRenownBotsText(line, copied, at);
                copied = at;
                FormatEx(number, sizeof(number), " MaxActive %d ", most);
                CopyRenownBotsText(number, 0, strlen(number));
            }
            continue;
        }
        bool quoted = c == '"';
        int start = quoted ? at + 1 : at;
        int end = start;
        while (end < length && !IsRenownBotsWordEnd(line[end], quoted))
        {
            end++;
        }
        at = quoted && end < length && line[end] == '"' ? end + 1 : end;
        if (!quoted && line[start] == '[' && line[start + 1] == '$')
        {
            continue;
        }
        int size = end - start + 1;
        strcopy(word, size < sizeof(word) ? size : sizeof(word), line[start]);
        if (g_RenownBotsKey[0] == '\0')
        {
            // An empty quoted key: kept as a key all the same.
            strcopy(g_RenownBotsKey, sizeof(g_RenownBotsKey), word[0] != '\0' ? word : "\"\"");
            continue;
        }
        int value = OnRenownBotsValue(g_RenownBotsKey, word);
        g_RenownBotsKey[0] = '\0';
        if (value > 0)
        {
            CopyRenownBotsText(line, copied, start);
            copied = end;
            IntToString(value, number, sizeof(number));
            CopyRenownBotsText(number, 0, strlen(number));
        }
    }
    CopyRenownBotsText(line, copied, length);
}

bool IsRenownBotsWordEnd(int c, bool quoted)
{
    if (c == '"' || c == '\r' || c == '\n')
    {
        return true;
    }
    return !quoted && (c <= ' ' || c == '{' || c == '}');
}

// Inside a WaveSpawn of a wave, at any depth.
bool IsRenownBotsInSpawn()
{
    return g_RenownBotsPathDepth >= 3 && StrEqual(g_RenownBotsPath[1], "Wave", false) && StrEqual(g_RenownBotsPath[2], "WaveSpawn", false);
}

// Returns the MaxActive to write into a WaveSpawn that has none of its own,
// or 0.
int OpenRenownBotsBlock()
{
    if (g_RenownBotsPathDepth < RENOWN_BOTS_DEPTH)
    {
        strcopy(g_RenownBotsPath[g_RenownBotsPathDepth], sizeof(g_RenownBotsPath[]), g_RenownBotsKey);
    }
    bool tank = StrEqual(g_RenownBotsKey, "Tank", false);
    g_RenownBotsPathDepth++;
    g_RenownBotsKey[0] = '\0';
    if (g_RenownBotsPathDepth == 2 && StrEqual(g_RenownBotsPath[1], "Wave", false))
    {
        g_RenownBotsWave++;
    }
    if (g_RenownBotsRead == RENOWN_BOTS_READ_TEMPLATES || !IsRenownBotsInSpawn())
    {
        return 0;
    }
    if (g_RenownBotsPathDepth > 3)
    {
        if (tank && g_RenownBotsRead == RENOWN_BOTS_READ_COUNTS)
        {
            g_RenownBotsSpawns.Set(g_RenownBotsSpawn, 1, RENOWN_BOTS_SPAWN_BOSS);
        }
        return 0;
    }
    g_RenownBotsSpawn++;
    if (g_RenownBotsRead == RENOWN_BOTS_READ_COUNTS)
    {
        // TF2's own values for a group that does not name them.
        int spawn[RENOWN_BOTS_SPAWN_FIELDS];
        spawn[RENOWN_BOTS_SPAWN_WAVE] = g_RenownBotsWave;
        spawn[RENOWN_BOTS_SPAWN_ACTIVE] = -1;
        spawn[RENOWN_BOTS_SPAWN_AT_ONCE] = 1;
        g_RenownBotsSpawns.PushArray(spawn, sizeof(spawn));
        return 0;
    }
    if (!IsRenownBotsSpawnMultiplied(g_RenownBotsSpawn) || g_RenownBotsSpawns.Get(g_RenownBotsSpawn, RENOWN_BOTS_SPAWN_ACTIVE) != -1)
    {
        return 0;
    }
    return GetRenownBotsSpawnMaxActive(g_RenownBotsSpawn);
}

void CloseRenownBotsBlock()
{
    g_RenownBotsKey[0] = '\0';
    if (g_RenownBotsPathDepth > 0)
    {
        g_RenownBotsPathDepth--;
    }
}

// Returns the number to write in this value's place, or 0 to keep it.
int OnRenownBotsValue(const char[] key, const char[] value)
{
    if (g_RenownBotsRead == RENOWN_BOTS_READ_TEMPLATES)
    {
        ReadRenownBotsTemplateValue(key, value);
        return 0;
    }
    if (!IsRenownBotsInSpawn())
    {
        return 0;
    }
    if (g_RenownBotsRead == RENOWN_BOTS_READ_COUNTS)
    {
        ReadRenownBotsSpawnValue(key, value);
        return 0;
    }
    if (g_RenownBotsPathDepth != 3 || !IsRenownBotsSpawnMultiplied(g_RenownBotsSpawn))
    {
        return 0;
    }
    if (StrEqual(key, "TotalCount", false))
    {
        return StringToInt(value) * g_RenownBotsReadLevel;
    }
    return StrEqual(key, "MaxActive", false) ? GetRenownBotsSpawnMaxActive(g_RenownBotsSpawn) : 0;
}

void ReadRenownBotsTemplateValue(const char[] key, const char[] value)
{
    if (g_RenownBotsPathDepth == 0)
    {
        if (StrEqual(key, "#base", false) || StrEqual(key, "#include", false))
        {
            char file[PLATFORM_MAX_PATH];
            strcopy(file, sizeof(file), value);
            NormalizeRenownPopfile(file, sizeof(file));
            if (g_RenownBotsFiles.FindString(file) == -1)
            {
                g_RenownBotsFiles.PushString(file);
            }
        }
        return;
    }
    if (g_RenownBotsPathDepth < 3 || !StrEqual(g_RenownBotsPath[1], "Templates", false))
    {
        return;
    }
    char name[RENOWN_BOTS_WORD];
    strcopy(name, sizeof(name), g_RenownBotsPath[2]);
    LowercaseRenownString(name);
    if (IsRenownBotsBossValue(key, value))
    {
        g_RenownBotsBosses.SetValue(name, 1);
    }
    else if (g_RenownBotsPathDepth == 3 && StrEqual(key, "Template", false))
    {
        g_RenownBotsParents.SetString(name, value);
    }
}

void ReadRenownBotsSpawnValue(const char[] key, const char[] value)
{
    int spawn = g_RenownBotsSpawn;
    if (g_RenownBotsPathDepth > 3)
    {
        if (IsRenownBotsBossValue(key, value) || (StrEqual(key, "Template", false) && IsRenownBotsBossTemplate(value)))
        {
            g_RenownBotsSpawns.Set(spawn, 1, RENOWN_BOTS_SPAWN_BOSS);
        }
        return;
    }
    if (StrEqual(key, "TotalCount", false))
    {
        g_RenownBotsSpawns.Set(spawn, StringToInt(value), RENOWN_BOTS_SPAWN_TOTAL);
    }
    else if (StrEqual(key, "MaxActive", false))
    {
        g_RenownBotsSpawns.Set(spawn, StringToInt(value), RENOWN_BOTS_SPAWN_ACTIVE);
    }
    else if (StrEqual(key, "SpawnCount", false))
    {
        g_RenownBotsSpawns.Set(spawn, StringToInt(value), RENOWN_BOTS_SPAWN_AT_ONCE);
    }
    else if (StrEqual(key, "Support", false) && !StrEqual(value, "Limited", false))
    {
        g_RenownBotsSpawns.Set(spawn, 1, RENOWN_BOTS_SPAWN_ENDLESS);
    }
}

bool IsRenownBotsBossValue(const char[] key, const char[] value)
{
    return StrEqual(key, "Attributes", false) && StrEqual(value, "UseBossHealthBar", false);
}

// The template, or one it is made from, has the boss health bar.
bool IsRenownBotsBossTemplate(const char[] robot)
{
    char name[RENOWN_BOTS_WORD];
    strcopy(name, sizeof(name), robot);
    for (int step = 0; step <= RENOWN_BOTS_TEMPLATE_DEPTH; step++)
    {
        LowercaseRenownString(name);
        int boss;
        if (g_RenownBotsBosses.GetValue(name, boss))
        {
            return true;
        }
        char parent[RENOWN_BOTS_WORD];
        if (!g_RenownBotsParents.GetString(name, parent, sizeof(parent)))
        {
            return false;
        }
        strcopy(name, sizeof(name), parent);
    }
    return false;
}
