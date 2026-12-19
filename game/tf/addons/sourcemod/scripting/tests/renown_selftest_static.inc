#if defined _RENOWN_SELFTEST_STATIC_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_STATIC_INCLUDED

// AOT self-test: static checks on the map and its mission file.
// Included from renown_aot_selftest.sp.

// ---------------------------------------------------------------- static checks

int CountByClass(const char[] classname)
{
    int count;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        count++;
    }
    return count;
}

int ObjectiveProp(const char[] prop)
{
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    if (resource == -1 || !HasEntProp(resource, Prop_Send, prop))
    {
        return -1;
    }
    return GetEntProp(resource, Prop_Send, prop);
}

bool ResolvePopfile(char[] popfile, int maxlen)
{
    popfile[0] = '\0';
    ConVar override = FindConVar("aot_popfile");
    if (override != null)
    {
        override.GetString(popfile, maxlen);
        TrimString(popfile);
        if (popfile[0] != '\0' && !StrEqual(popfile, "auto", false))
        {
            return true;
        }
    }
    // AOT 1.5 lists most maps as "auto" and picks a mission as the map
    // loads: check the mission it runs, not the word "auto" (#183).
    if (GetFeatureStatus(FeatureType_Native, "AOT_GetMission") == FeatureStatus_Available
        && AOT_GetMission(popfile, maxlen))
    {
        TrimString(popfile);
        if (popfile[0] != '\0' && !StrEqual(popfile, "auto", false))
        {
            return true;
        }
    }
    popfile[0] = '\0';
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), POPFILE_CONFIG);
    KeyValues config = new KeyValues("AotPopfiles");
    bool ok = config.ImportFromFile(path);
    if (ok)
    {
        config.GetString(g_Map, popfile, maxlen);
    }
    delete config;
    TrimString(popfile);
    return popfile[0] != '\0' && !StrEqual(popfile, "auto", false);
}

// The file the plugin loads for a mission (aot_popfiles.inc): a mission named
// <map>_<template> without a file of its own is served by the template every
// map shares.
void PopfilePath(const char[] popfile, char[] path, int maxlen)
{
    char loadName[PLATFORM_MAX_PATH];
    AOT_GetPopfileLoadName(g_Map, popfile, loadName, sizeof(loadName));
    AOT_FormatPopfilePath(loadName, path, maxlen);
}

bool IsSoundKey(const char[] key)
{
    return StrEqual(key, "Sound", false)
        || StrEqual(key, "FirstSpawnWarningSound", false)
        || StrEqual(key, "LastSpawnWarningSound", false)
        || StrEqual(key, "DoneWarningSound", false)
        || StrEqual(key, "StartWaveWarningSound", false);
}

// Reads a popfile and its #base files line by line. Waves are counted only in
// the top file. Returns false when a file is missing.
bool ScanPopfile(const char[] popfile, int depth, StringMap wheres, StringMap sounds, StringMap icons, int &waves)
{
    char path[PLATFORM_MAX_PATH];
    PopfilePath(popfile, path, sizeof(path));
    File file = OpenFile(path, "r", true, NULL_STRING);
    if (file == null)
    {
        Result("FAIL", "popfile", "%s is missing", path);
        return false;
    }
    bool ok = true;
    int braces;
    char line[512];
    char key[128];
    char value[256];
    while (!file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        int comment = StrContains(line, "//");
        if (comment != -1)
        {
            line[comment] = '\0';
        }
        TrimString(line);
        if (line[0] == '\0')
        {
            continue;
        }
        char base[PLATFORM_MAX_PATH];
        if (AOT_ReadPopfileBase(line, base, sizeof(base)))
        {
            if (depth >= AOT_POPFILE_BASE_DEPTH)
            {
                Result("FAIL", "popfile", "%s nests #base files too deep", path);
                ok = false;
            }
            else if (!ScanPopfile(base, depth + 1, wheres, sounds, icons, waves))
            {
                ok = false;
            }
            continue;
        }

        key[0] = '\0';
        value[0] = '\0';
        int next = BreakString(line, key, sizeof(key));
        if (next != -1)
        {
            BreakString(line[next], value, sizeof(value));
        }
        if (depth == 0 && braces == 1 && StrEqual(key, "Wave", false))
        {
            waves++;
        }
        if (value[0] != '\0' && value[0] != '{')
        {
            if (StrEqual(key, "Where", false) || StrEqual(key, "ClosestPoint", false))
            {
                if (!StrEqual(value, "Ahead", false) && !StrEqual(value, "Behind", false) && !StrEqual(value, "Anywhere", false))
                {
                    wheres.SetValue(value, 1);
                }
            }
            else if (StrEqual(key, "ClassIcon", false))
            {
                icons.SetValue(value, 1);
            }
            else if (IsSoundKey(key))
            {
                sounds.SetValue(value, 1);
            }
        }

        for (int i = 0; line[i] != '\0'; i++)
        {
            if (line[i] == '{')
            {
                braces++;
            }
            else if (line[i] == '}')
            {
                braces--;
            }
        }
    }
    delete file;
    return ok;
}

bool SoundResolves(const char[] sound)
{
    if (StrContains(sound, ".wav", false) != -1 || StrContains(sound, ".mp3", false) != -1)
    {
        int start;
        while (sound[start] == ')' || sound[start] == '(' || sound[start] == '#' || sound[start] == '*' || sound[start] == '^' || sound[start] == '@' || sound[start] == '<' || sound[start] == '>' || sound[start] == '!' || sound[start] == '?')
        {
            start++;
        }
        char path[PLATFORM_MAX_PATH];
        FormatEx(path, sizeof(path), "sound/%s", sound[start]);
        return FileExists(path, true);
    }
    int channel;
    int level;
    float volume;
    int pitch;
    char sample[PLATFORM_MAX_PATH];
    return GetGameSoundParams(sound, channel, level, volume, pitch, sample, sizeof(sample));
}

int CountSpawnPoints(const char[] name, int &disabled)
{
    int count;
    disabled = 0;
    char target[64];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        GetEntPropString(entity, Prop_Data, "m_iName", target, sizeof(target));
        if (StrEqual(target, name))
        {
            count++;
            if (HasEntProp(entity, Prop_Data, "m_bDisabled") && GetEntProp(entity, Prop_Data, "m_bDisabled"))
            {
                disabled++;
            }
        }
    }
    return count;
}

// The guide and the menu answer on every server: Missions, Gauntlet and AOT
// run the same renown.smx, so each map of the suite checks the commands.
void CheckPlayerCommands()
{
    char commands[][] = { "sm_guide", "sm_renown", "sm_live", "sm_records", "sm_settings", "sm_perk", "sm_version" };
    char missing[128];
    for (int index = 0; index < sizeof(commands); index++)
    {
        if (!CommandExists(commands[index]))
        {
            Format(missing, sizeof(missing), "%s %s", missing, commands[index]);
        }
    }
    if (missing[0] == '\0')
    {
        Result("PASS", "player-commands", "!guide and the player commands are registered");
    }
    else
    {
        Result("FAIL", "player-commands", "missing:%s", missing);
    }
}

void RunStaticChecks()
{
    g_MaxWaves = 0;
    int mvm = GameRules_GetProp("m_bPlayingMannVsMachine");
    if (mvm)
    {
        Result("PASS", "mvm-mode", "game rules run Mann vs. Machine");
    }
    else
    {
        Result("FAIL", "mvm-mode", "game rules are not in Mann vs. Machine mode");
    }

    int logic = CountByClass("tf_logic_mann_vs_machine");
    if (logic > 0)
    {
        Result("PASS", "mvm-logic", "%d tf_logic_mann_vs_machine", logic);
    }
    else
    {
        Result("FAIL", "mvm-logic", "no tf_logic_mann_vs_machine entity");
    }
    int upgrades = CountByClass("func_upgradestation");
    Info("info_populator %d, func_upgradestation %d, func_respawnroom %d", CountByClass("info_populator"), upgrades, CountByClass("func_respawnroom"));
    // AOT puts an upgrade station on every RED resupply cabinet of a normal map.
    if (strncmp(g_Map, "mvm_", 4, false) != 0)
    {
        Result(upgrades > 0 ? "PASS" : "FAIL", "upgrade-stations", "%d func_upgradestation", upgrades);
    }
    CheckPlayerCommands();

    int maxWaves = ObjectiveProp("m_nMannVsMachineMaxWaveCount");
    if (maxWaves > 0)
    {
        Result("PASS", "waves-loaded", "the game read %d waves", maxWaves);
        g_MaxWaves = maxWaves;
    }
    else if (IsEndlessMvm())
    {
        // An Expedition runs TF2's endless MvM, which has no wave count.
        g_MaxWaves = g_EntryWaves > 0 ? g_EntryWaves : 6;
        Result("PASS", "waves-loaded", "endless MvM (Expedition); running %d waves", g_MaxWaves);
    }
    else
    {
        Result("FAIL", "waves-loaded", "the game has no waves (objective resource says %d); the mission file did not load", maxWaves);
    }

    // Spawn rooms for the RED team.
    int redSpawns;
    int blueSpawns;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        int team = GetEntProp(entity, Prop_Send, "m_iTeamNum");
        if (team == 2)
        {
            redSpawns++;
        }
        else if (team == 3)
        {
            blueSpawns++;
        }
    }
    if (redSpawns > 0)
    {
        Result("PASS", "red-spawns", "%d RED spawn points", redSpawns);
    }
    else
    {
        Result("FAIL", "red-spawns", "no RED spawn points");
    }
    Info("BLU spawn points %d", blueSpawns);

    // Intel, bomb and capture zones.
    int redFlags;
    int blueFlags;
    int otherFlags;
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "item_teamflag")) != -1)
    {
        int team = GetEntProp(entity, Prop_Send, "m_iTeamNum");
        if (team == 2)
        {
            redFlags++;
        }
        else if (team == 3)
        {
            blueFlags++;
        }
        else
        {
            otherFlags++;
        }
    }
    int redZones;
    int blueZones;
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "func_capturezone")) != -1)
    {
        int team = GetEntProp(entity, Prop_Send, "m_iTeamNum");
        if (team == 2)
        {
            redZones++;
        }
        else if (team == 3)
        {
            blueZones++;
        }
    }
    Info("flags RED %d BLU %d neutral %d; capture zones RED %d BLU %d", redFlags, blueFlags, otherFlags, redZones, blueZones);
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "item_teamflag")) != -1)
    {
        char flagName[64];
        GetEntPropString(entity, Prop_Data, "m_iName", flagName, sizeof(flagName));
        Info("flag \"%s\": team %d, type %d, status %d, disabled %d", flagName, GetEntProp(entity, Prop_Send, "m_iTeamNum"), GetEntProp(entity, Prop_Send, "m_nType"),
            GetEntProp(entity, Prop_Send, "m_nFlagStatus"), GetEntProp(entity, Prop_Send, "m_bDisabled"));
    }
    if (!g_StaticOnly && redFlags > 0)
    {
        Info("%d RED intel on the map: the robots' objective, as the bomb is on an MvM map", redFlags);
    }

    // Mission file and what it needs from the map.
    g_Popfile[0] = '\0';
    if (!g_StaticOnly && StrEqual(g_EntryMode, "aot"))
    {
        if (!ResolvePopfile(g_Popfile, sizeof(g_Popfile)))
        {
            Result("FAIL", "popfile", "no AOT mission set for this map in %s", POPFILE_CONFIG);
        }
        else
        {
            StringMap wheres = new StringMap();
            StringMap sounds = new StringMap();
            StringMap icons = new StringMap();
            int waves;
            if (ScanPopfile(g_Popfile, 0, wheres, sounds, icons, waves))
            {
                char servedBy[PLATFORM_MAX_PATH];
                PopfilePath(g_Popfile, servedBy, sizeof(servedBy));
                Result("PASS", "popfile", "%s and its #base files are present (%d waves in the file, read from %s)", g_Popfile, waves, servedBy);
                int objective = FindEntityByClassname(-1, "tf_objective_resource");
                if (objective != -1 && HasEntProp(objective, Prop_Send, "m_iszMvMPopfileName"))
                {
                    char live[PLATFORM_MAX_PATH];
                    GetEntPropString(objective, Prop_Send, "m_iszMvMPopfileName", live, sizeof(live));
                    Info("the game runs %s", live);
                }
            }
            if (maxWaves > 0 && waves > 0 && waves != maxWaves)
            {
                Result("WARN", "waves-loaded", "file has %d waves, game read %d", waves, maxWaves);
            }
            CheckWheres(wheres);
            CheckCommonSpawnNames();
            CheckPopSounds(sounds);
            CheckIcons(icons);
            delete wheres;
            delete sounds;
            delete icons;
        }
    }

    CheckMvmSounds();
    CheckModels();
}
