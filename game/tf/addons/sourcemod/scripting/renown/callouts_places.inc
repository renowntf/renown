#if defined _RENOWN_CALLOUTS_PLACES_INCLUDED
    #endinput
#endif
#define _RENOWN_CALLOUTS_PLACES_INCLUDED

// !callout: finds the places of the current map (see callouts.inc, which
// includes this file).

bool AddRenownCallout(const char[] name, const float spot[3])
{
    if (g_CalloutCount >= RENOWN_CALLOUTS_MAX || name[0] == '\0')
    {
        return false;
    }
    for (int i = 0; i < g_CalloutCount; i++)
    {
        float gap = GetVectorDistance(g_CalloutSpots[i], spot);
        if (gap < RENOWN_CALLOUTS_SAME_SPOT || (gap < RENOWN_CALLOUTS_SAME_NAME && StrEqual(g_CalloutNames[i], name)))
        {
            return false;
        }
    }
    strcopy(g_CalloutNames[g_CalloutCount], RENOWN_CALLOUTS_NAME, name);
    g_CalloutSpots[g_CalloutCount] = spot;
    g_CalloutCount++;
    return true;
}

// Places that share a name get a number each: "Upgrade Station 1", "... 2".
void NumberRenownCallouts()
{
    char name[RENOWN_CALLOUTS_NAME];
    for (int i = 0; i < g_CalloutCount; i++)
    {
        strcopy(name, sizeof(name), g_CalloutNames[i]);
        int number = 1;
        for (int j = i + 1; j < g_CalloutCount; j++)
        {
            if (StrEqual(g_CalloutNames[j], name))
            {
                number++;
                FormatEx(g_CalloutNames[j], RENOWN_CALLOUTS_NAME, "%.27s %d", name, number);
            }
        }
        if (number > 1)
        {
            FormatEx(g_CalloutNames[i], RENOWN_CALLOUTS_NAME, "%.27s 1", name);
        }
    }
}

// "Loading Gate A" is a name to read. "#Badlands_cap_cp3" and
// "Foundry_cap_cp3" are translation keys, which only the client can look up.
bool IsRenownCalloutNameReadable(const char[] name)
{
    return name[0] != '\0' && name[0] != '#' && FindCharInString(name, '_') == -1;
}

void AddRenownCalloutEntities(const char[] classname, const char[] name)
{
    float spot[3];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        if (GetRenownMercEntityCenter(entity, spot))
        {
            AddRenownCallout(name, spot);
        }
    }
}

// Where the robots come in: the map's own MvM spawn, or else a spawn of the
// robots' team that is in use.
bool FindRenownCalloutRobotSpawn(float spot[3])
{
    int entity = -1, other = -1;
    char name[64];
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        if (GetRenownSpawnPointTeam(entity) != RenownRobotTeam())
        {
            continue;
        }
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        if (StrEqual(name, "spawnbot", false))
        {
            return GetRenownSpawnEntityOrigin(entity, spot);
        }
        if (other == -1 && !IsRenownRadarDisabled(entity, Prop_Data))
        {
            other = entity;
        }
    }
    return other != -1 && GetRenownSpawnEntityOrigin(other, spot);
}

// Which path an arrow hologram belongs to, by the name the map gave it:
// -1 left, 1 right, 0 both or not said. The "high" arrows are a second,
// higher path; they count as no side, so a flank is on the main one.
int GetRenownCalloutArrowSide(const char[] name)
{
    if (StrContains(name, "high", false) != -1)
    {
        return 0;
    }
    bool left = StrContains(name, "left", false) != -1;
    bool right = StrContains(name, "right", false) != -1;
    return left == right ? 0 : (left ? -1 : 1);
}

// The bomb path's arrows: x, y, z and the side of each.
ArrayList ReadRenownCalloutArrows()
{
    ArrayList arrows = new ArrayList(4);
    char text[PLATFORM_MAX_PATH];
    float spot[3];
    any arrow[4];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "prop_dynamic*")) != -1)
    {
        GetEntPropString(entity, Prop_Data, "m_ModelName", text, sizeof(text));
        if (!StrEqual(text, RENOWN_CALLOUTS_HOLOGRAM, false) || !GetRenownSpawnEntityOrigin(entity, spot))
        {
            continue;
        }
        GetEntPropString(entity, Prop_Data, "m_iName", text, sizeof(text));
        arrow[0] = spot[0];
        arrow[1] = spot[1];
        arrow[2] = spot[2];
        arrow[3] = GetRenownCalloutArrowSide(text);
        arrows.PushArray(arrow);
    }
    return arrows;
}

void GetRenownCalloutArrow(ArrayList arrows, int index, float spot[3])
{
    for (int axis = 0; axis < 3; axis++)
    {
        spot[axis] = arrows.Get(index, axis);
    }
}

// The arrow nearest a point.
bool FindRenownCalloutFront(ArrayList arrows, const float from[3], float front[3])
{
    float spot[3], best = -1.0;
    for (int i = 0; i < arrows.Length; i++)
    {
        GetRenownCalloutArrow(arrows, i, spot);
        float distance = GetVectorDistance(spot, from);
        if (best < 0.0 || distance < best)
        {
            best = distance;
            front = spot;
        }
    }
    return best >= 0.0;
}

// The arrow of one side farthest from every arrow of the other side. False
// on a map that does not tell the sides apart.
bool FindRenownCalloutFlank(ArrayList arrows, int side, float flank[3])
{
    float spot[3], other[3], best = 0.0;
    for (int i = 0; i < arrows.Length; i++)
    {
        if (arrows.Get(i, 3) != side)
        {
            continue;
        }
        GetRenownCalloutArrow(arrows, i, spot);
        float gap = -1.0;
        for (int j = 0; j < arrows.Length; j++)
        {
            if (arrows.Get(j, 3) != -side)
            {
                continue;
            }
            GetRenownCalloutArrow(arrows, j, other);
            float distance = GetVectorDistance(spot, other);
            if (gap < 0.0 || distance < gap)
            {
                gap = distance;
            }
        }
        if (gap > best)
        {
            best = gap;
            flank = spot;
        }
    }
    return best > 0.0;
}

void AddRenownCalloutPoints()
{
    char name[64];
    float spot[3];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "team_control_point")) != -1)
    {
        // A Raid puts its own point here, with its own marker (raid_cp.inc).
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        if (StrContains(name, RENOWN_RAID_CP_PREFIX) == 0 || !GetRenownSpawnEntityOrigin(entity, spot))
        {
            continue;
        }
        GetEntPropString(entity, Prop_Data, "m_iszPrintName", name, sizeof(name));
        AddRenownCallout(IsRenownCalloutNameReadable(name) ? name : "Control point", spot);
    }
}

void AddRenownCalloutZones()
{
    float spot[3];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "func_capturezone")) != -1)
    {
        if (GetRenownMercEntityCenter(entity, spot))
        {
            AddRenownCallout(IsMvMMap() ? "Bomb hatch" : "Capture zone", spot);
        }
    }
}

// The first entity with this targetname.
bool FindRenownCalloutNamed(const char[] target, float spot[3])
{
    char name[64];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "*")) != -1)
    {
        if (!HasEntProp(entity, Prop_Data, "m_iName"))
        {
            continue;
        }
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        if (StrEqual(name, target, false))
        {
            return GetRenownMercEntityCenter(entity, spot);
        }
    }
    return false;
}

// The places the config names for one map.
void AddRenownCalloutConfig(KeyValues config, const char[] map)
{
    config.Rewind();
    if (!config.JumpToKey(map) || !config.GotoFirstSubKey())
    {
        return;
    }
    char name[RENOWN_CALLOUTS_NAME], value[64];
    float spot[3];
    do
    {
        config.GetSectionName(name, sizeof(name));
        config.GetString("entity", value, sizeof(value));
        if (value[0] != '\0')
        {
            if (!FindRenownCalloutNamed(value, spot))
            {
                continue;
            }
        }
        else
        {
            config.GetString("origin", value, sizeof(value));
            if (value[0] == '\0')
            {
                continue;
            }
            config.GetVector("origin", spot);
        }
        AddRenownCallout(name, spot);
    }
    while (config.GotoNextKey());
}

void ReadRenownCallouts(KeyValues config, const char[] map)
{
    g_CalloutCount = 0;
    AddRenownCalloutConfig(config, map);
    float robots[3], spot[3];
    bool spawn = FindRenownCalloutRobotSpawn(robots);
    ArrayList arrows = ReadRenownCalloutArrows();
    if (spawn && FindRenownCalloutFront(arrows, robots, spot))
    {
        AddRenownCallout("Front", spot);
    }
    if (FindRenownCalloutFlank(arrows, -1, spot))
    {
        AddRenownCallout("Left flank", spot);
    }
    if (FindRenownCalloutFlank(arrows, 1, spot))
    {
        AddRenownCallout("Right flank", spot);
    }
    delete arrows;
    AddRenownCalloutZones();
    AddRenownCalloutPoints();
    AddRenownCalloutEntities("func_upgradestation", "Upgrade Station");
    if (spawn)
    {
        AddRenownCallout("Robot spawn", robots);
    }
    AddRenownCalloutEntities("item_healthkit_full", "Full health kit");
    NumberRenownCallouts();
}

void ReadRenownCalloutsNow()
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), RENOWN_CALLOUTS_CONFIG);
    KeyValues config = new KeyValues("RenownCallouts");
    if (FileExists(path) && !config.ImportFromFile(path))
    {
        LogError("Renown callouts could not be loaded: %s", path);
    }
    ReadRenownCallouts(config, g_CurrentMap);
    delete config;
    if (g_CalloutLogged)
    {
        return;
    }
    g_CalloutLogged = true;
    LogMessage("Renown callouts: %d places on %s", g_CalloutCount, g_CurrentMap);
    for (int i = 0; i < g_CalloutCount; i++)
    {
        LogMessage("Renown callouts: %s at %.0f %.0f %.0f", g_CalloutNames[i], g_CalloutSpots[i][0], g_CalloutSpots[i][1], g_CalloutSpots[i][2]);
    }
}
