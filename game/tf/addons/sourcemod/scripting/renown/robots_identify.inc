#if defined _RENOWN_ROBOTS_IDENTIFY_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOTS_IDENTIFY_INCLUDED

// Robots: telling which robot a bot is, and its id, name and icon.
// Included from robots.inc.

// Reads who the robot in this slot is and counts it as seen. Returns its
// place in the list, or -1 when it cannot be told.
int IdentifyRenownRobot(int client)
{
    if (g_RobotOfClient[client] != -1)
    {
        return g_RobotOfClient[client];
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    if (classIndex < 1 || classIndex > 9)
    {
        return -1;
    }
    // The escort bots of an Expedition are on the defenders' side, and an
    // objective bot is not from the population file.
    if (IsObjectiveBot(client))
    {
        return -1;
    }

    char name[RENOWN_ROBOT_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    StripRenownNameNumber(name);
    CleanRenownRobotName(name);
    char id[RENOWN_ROBOT_ID_LENGTH];
    BuildRenownRobotId(name, id, sizeof(id));
    if (IsRenownUnnamedRobotId(id))
    {
        strcopy(id, sizeof(id), g_RobotClassIds[classIndex]);
        strcopy(name, sizeof(name), g_RobotClassLabels[classIndex]);
    }
    // A robot named after a Halloween boss does not get the boss's page, and
    // the API refuses a report that tries.
    if (strncmp(id, RENOWN_ROBOT_HALLOWEEN_PREFIX, strlen(RENOWN_ROBOT_HALLOWEEN_PREFIX)) == 0)
    {
        return -1;
    }

    bool giant = HasEntProp(client, Prop_Send, "m_bIsMiniBoss") && GetEntProp(client, Prop_Send, "m_bIsMiniBoss") != 0;
    bool boss = HasEntProp(client, Prop_Send, "m_bUseBossHealthBar") && GetEntProp(client, Prop_Send, "m_bUseBossHealthBar") != 0;
    char icon[RENOWN_ROBOT_ICON_LENGTH];
    icon[0] = '\0';
    if (HasEntProp(client, Prop_Send, "m_iszClassIcon"))
    {
        GetEntPropString(client, Prop_Send, "m_iszClassIcon", icon, sizeof(icon));
        CleanRenownRobotIcon(icon);
    }

    int robot = FindOrAddRenownRobot(id, name, icon, classIndex, giant, boss);
    if (robot == -1)
    {
        return -1;
    }
    g_RobotOfClient[client] = robot;
    g_RobotClientClass[client] = classIndex;
    g_RobotClientGiant[client] = giant;
    g_RobotClientBoss[client] = boss;
    strcopy(g_RobotClientIcon[client], sizeof(g_RobotClientIcon[]), icon);
    CountRenownRobotSeen(robot, classIndex, giant, boss, icon);
    return robot;
}

// The id of a robot its population file leaves unnamed: nothing, "TFBot", or
// "Heavyweapons", which is what TF2 calls the Heavy's class. The other
// classes' names give the ids they have here. Mirrors robotIdFromName in
// robot-log.ts, which still reads the Heavy's old id.
bool IsRenownUnnamedRobotId(const char[] id)
{
    return id[0] == '\0' || StrEqual(id, "tfbot") || StrEqual(id, "heavyweapons");
}

int FindOrAddRenownRobot(const char[] id, const char[] name, const char[] icon, int classIndex, bool giant, bool boss)
{
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        if (StrEqual(g_RobotIds[robot], id))
        {
            return robot;
        }
    }
    if (g_RobotCount >= RENOWN_MAX_ROBOTS)
    {
        if (!g_RobotListFullLogged)
        {
            g_RobotListFullLogged = true;
            LogError("Renown robot list is full (%d kinds); new kinds are not logged until the next map", RENOWN_MAX_ROBOTS);
        }
        return -1;
    }
    int robot = g_RobotCount++;
    strcopy(g_RobotIds[robot], sizeof(g_RobotIds[]), id);
    strcopy(g_RobotNames[robot], sizeof(g_RobotNames[]), name);
    strcopy(g_RobotIcons[robot], sizeof(g_RobotIcons[]), icon);
    g_RobotClass[robot] = classIndex;
    g_RobotGiant[robot] = giant;
    g_RobotBoss[robot] = boss;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RobotSeen[client][robot] = 0;
        g_RobotDestroyed[client][robot] = 0;
        g_RobotSentSeen[client][robot] = 0;
        g_RobotSentDestroyed[client][robot] = 0;
        g_RobotSessionSeen[client][robot] = false;
        g_RobotSessionDestroyed[client][robot] = false;
    }
    return robot;
}

// When a player already has a robot's name, TF2 puts a number in front of the
// robot's: "(1)Soldier". The number is not part of who the robot is.
void StripRenownNameNumber(char[] name)
{
    if (name[0] != '(')
    {
        return;
    }
    int index = 1;
    while (name[index] >= '0' && name[index] <= '9')
    {
        index++;
    }
    if (index == 1 || name[index] != ')' || name[index + 1] == '\0')
    {
        return;
    }
    int start = index + 1;
    int length = 0;
    while (name[start + length] != '\0')
    {
        name[length] = name[start + length];
        length++;
    }
    name[length] = '\0';
}

// The same rule as robotIdFromName in robot-log.ts, byte by byte: a to z and
// 0 to 9 stay, A to Z become lower case, every run of other bytes is one
// dash, and no dash at either end.
void BuildRenownRobotId(const char[] name, char[] id, int maxlen)
{
    int length = 0;
    bool gap = false;
    for (int index = 0; name[index] != '\0' && length < maxlen - 1; index++)
    {
        int current = name[index] & 0xFF;
        if (current >= 'A' && current <= 'Z')
        {
            current += 32;
        }
        if ((current < 'a' || current > 'z') && (current < '0' || current > '9'))
        {
            gap = true;
            continue;
        }
        if (gap && length > 0)
        {
            if (length + 2 > maxlen - 1)
            {
                break;
            }
            id[length++] = '-';
        }
        gap = false;
        id[length++] = current;
    }
    id[length] = '\0';
}

// What goes to the site is JSON, which takes only whole UTF-8 characters, and
// leaves out a text that holds anything else. TF2 cuts a long name in the
// middle of one, and a name can hold control characters. Each such byte
// becomes a question mark. For robots, and for a merc's name and words.
void CleanRenownRobotName(char[] name)
{
    int index = 0;
    while (name[index] != '\0')
    {
        int lead = name[index] & 0xFF;
        if (lead < 0x80)
        {
            if (lead < 0x20 || lead == 0x7F)
            {
                name[index] = '?';
            }
            index++;
            continue;
        }
        int more = 0;
        if (lead >= 0xC2 && lead <= 0xDF)
        {
            more = 1;
        }
        else if (lead >= 0xE0 && lead <= 0xEF)
        {
            more = 2;
        }
        else if (lead >= 0xF0 && lead <= 0xF4)
        {
            more = 3;
        }
        bool whole = more > 0;
        for (int offset = 1; whole && offset <= more; offset++)
        {
            int next = name[index + offset] & 0xFF;
            if (next < 0x80 || next > 0xBF)
            {
                whole = false;
            }
        }
        if (whole)
        {
            // The ranges UTF-8 leaves out: too long a form, the surrogates,
            // and anything past the last code point.
            int second = name[index + 1] & 0xFF;
            if ((lead == 0xE0 && second < 0xA0) || (lead == 0xED && second > 0x9F) || (lead == 0xF0 && second < 0x90) || (lead == 0xF4 && second > 0x8F))
            {
                whole = false;
            }
        }
        if (!whole)
        {
            name[index] = '?';
            index++;
            continue;
        }
        index += more + 1;
    }
    TrimString(name);
}

// An icon is a file name such as "heavy_deflector".
void CleanRenownRobotIcon(char[] icon)
{
    for (int index = 0; icon[index] != '\0'; index++)
    {
        int current = icon[index] & 0xFF;
        if (current >= 'A' && current <= 'Z')
        {
            icon[index] = current + 32;
        }
        else if ((current < 'a' || current > 'z') && (current < '0' || current > '9') && current != '_')
        {
            icon[index] = '_';
        }
    }
}
