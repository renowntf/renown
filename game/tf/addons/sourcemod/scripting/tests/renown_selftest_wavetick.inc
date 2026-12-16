#if defined _RENOWN_SELFTEST_WAVETICK_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_WAVETICK_INCLUDED

// AOT self-test: watching a running wave and killing its robots.
// Included from renown_aot_selftest.sp.

void TickWave()
{
    float seconds = StateSeconds();
    float now = GetEngineTime();
    if (g_ModelsPending && seconds >= 10.0)
    {
        CheckModelsLate();
    }

    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_Tracked[client] || !IsClientInGame(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        if (now - g_SpawnAt[client] < 12.0)
        {
            continue;
        }
        g_Tracked[client] = false;
        float pos[3];
        GetClientAbsOrigin(client, pos);
        if (GetVectorDistance(pos, g_SpawnPos[client]) >= 96.0)
        {
            g_Moved++;
        }
        else
        {
            g_Stuck++;
            char className[16];
            RobotClassName(TF2_GetPlayerClass(client), className, sizeof(className));
            if (StrContains(g_StuckClasses, className) == -1 && strlen(g_StuckClasses) < sizeof(g_StuckClasses) - 20)
            {
                if (g_StuckClasses[0] != '\0')
                {
                    StrCat(g_StuckClasses, sizeof(g_StuckClasses), " ");
                }
                StrCat(g_StuckClasses, sizeof(g_StuckClasses), className);
            }
        }
    }

    if (g_Spawned == 0 && seconds >= 60.0)
    {
        g_WavesRun++;
        Result("FAIL", g_WaveCheck, "no robots spawned in 60 s (enemies left %d)", ObjectiveProp("m_nMannVsMachineWaveEnemyCount"));
        NextWave();
        return;
    }

    if (seconds >= WatchSeconds())
    {
        KillRobots();
    }

    int schedule = WaveSchedule();
    if (seconds >= StuckSeconds(schedule))
    {
        g_WavesRun++;
        Result("FAIL", g_WaveCheck, "wave did not end in %.0f s (its popfile spawns for %d s): %d robots spawned, %d killed, %d alive, %d robots in the wave", seconds, schedule, g_Spawned, g_Killed, LiveRobots(), ObjectiveProp("m_nMannVsMachineWaveEnemyCount"));
        NoteLiveRobots();
        ArrivalResult();
        NextWave();
    }
}

// Time a wave gets past its own spawn schedule before it counts as stuck:
// the last squad still walks out and the test kills it.
#define WAVE_LIMIT_GRACE 120

// Seconds the running wave's popfile takes to send all its robots, as
// tools/wave-pars.ts reads it (WaitBeforeStarting, WaitBetweenSpawns,
// WaitForAllSpawned and the rest); 0 for a popfile or wave it never saw.
int WaveSchedule()
{
    char popfile[PLATFORM_MAX_PATH];
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    if (resource != -1 && HasEntProp(resource, Prop_Send, "m_iszMvMPopfileName"))
    {
        GetEntPropString(resource, Prop_Send, "m_iszMvMPopfileName", popfile, sizeof(popfile));
    }
    if (popfile[0] == '\0')
    {
        strcopy(popfile, sizeof(popfile), g_Popfile);
    }
    int slash = FindCharInString(popfile, '/', true);
    if (slash != -1)
    {
        strcopy(popfile, sizeof(popfile), popfile[slash + 1]);
    }
    ReplaceString(popfile, sizeof(popfile), ".pop", "", false);
    int first, count;
    int wave = g_EventWave + 1;
    if (wave >= 1 && FindParPopfile(popfile, first, count) && wave <= count)
    {
        return g_RenownParWaves[first + wave - 1][0];
    }
    return 0;
}

// aot_selftest_wave_limit, or longer for a wave whose popfile alone spawns
// for longer: Bone Shaker's wave 6 sends Uber Medic squads for 330 s.
float StuckSeconds(int schedule)
{
    float limit = g_CvarWaveLimit.FloatValue;
    float needed = float(schedule + WAVE_LIMIT_GRACE);
    return schedule > 0 && needed > limit ? needed : limit;
}

// The popfile and its first wave's row in g_RenownParWaves (from
// renown/wave_pars.generated.inc), or false for a popfile the tool never saw.
bool FindParPopfile(const char[] popfile, int &first, int &count)
{
    for (int index = 0; index < RENOWN_PAR_POPFILES; index++)
    {
        if (StrEqual(popfile, g_RenownParPopfiles[index], false))
        {
            first = g_RenownParFirst[index];
            int next = index + 1 < RENOWN_PAR_POPFILES ? g_RenownParFirst[index + 1] : RENOWN_PAR_WAVES;
            count = next - first;
            return true;
        }
    }
    return false;
}

// The robots still alive when a wave is given up: who they are and why the
// test's hits did nothing (a robot in its spawn room cannot be hurt).
void NoteLiveRobots()
{
    int noted;
    for (int client = 1; client <= MaxClients && noted < 8; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != 3 || !IsPlayerAlive(client))
        {
            continue;
        }
        noted++;
        char robotName[64];
        GetClientName(client, robotName, sizeof(robotName));
        float pos[3];
        float velocity[3];
        GetClientAbsOrigin(client, pos);
        GetEntPropVector(client, Prop_Data, "m_vecAbsVelocity", velocity);
        bool invulnerable = TF2_IsPlayerInCondition(client, TFCond_Ubercharged) || TF2_IsPlayerInCondition(client, TFCond_UberchargedHidden) || TF2_IsPlayerInCondition(client, TFCond_UberchargedCanteen);
        Info("still alive: %s, health %d, %s, at %.0f %.0f %.0f, %.0f units from its spawn, speed %.0f, alive %.0f s%s",
            robotName, GetClientHealth(client), invulnerable ? "cannot be hurt (in its spawn room or ubered)" : "can be hurt",
            pos[0], pos[1], pos[2], g_SpawnAt[client] > 0.0 ? GetVectorDistance(pos, g_SpawnPos[client]) : -1.0,
            GetVectorLength(velocity), g_SpawnAt[client] > 0.0 ? GetEngineTime() - g_SpawnAt[client] : -1.0,
            GetEntPropEnt(client, Prop_Send, "m_hItem") != -1 ? ", carries a flag" : "");
    }
}

int LiveRobots()
{
    int count;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsFakeClient(client) && GetClientTeam(client) == 3 && IsPlayerAlive(client))
        {
            count++;
        }
    }
    return count;
}

// One line before the first kill of a wave: how far the robots got, where
// the pressure marker is (Raid, Escort) and how many roam markers are out
// (Expeditions, the Gauntlet).
void NoteBeforeKill(int merc)
{
    int alive;
    int left;
    float farthest;
    float nearestMerc = -1.0;
    float mercPos[3];
    if (merc > 0)
    {
        GetClientAbsOrigin(merc, mercPos);
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != 3 || !IsPlayerAlive(client))
        {
            continue;
        }
        alive++;
        float pos[3];
        GetClientAbsOrigin(client, pos);
        if (g_SpawnAt[client] > 0.0)
        {
            float moved = GetVectorDistance(pos, g_SpawnPos[client]);
            if (moved >= 96.0)
            {
                left++;
            }
            if (moved > farthest)
            {
                farthest = moved;
            }
        }
        if (merc > 0)
        {
            float gap = GetVectorDistance(pos, mercPos);
            if (nearestMerc < 0.0 || gap < nearestMerc)
            {
                nearestMerc = gap;
            }
        }
    }
    char marker[96];
    strcopy(marker, sizeof(marker), "none");
    int roamMarkers;
    int flag = -1;
    char target[64];
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        GetEntPropString(flag, Prop_Data, "m_iName", target, sizeof(target));
        bool roam = StrEqual(target, "renown_expedition_roam");
        bool pressure = StrEqual(target, "renown_expedition_pressure");
        if (roam)
        {
            roamMarkers++;
        }
        // Renown's pressure marker, or AOT's own on maps with no flag.
        if (pressure || StrEqual(target, "aot_robot_marker"))
        {
            float flagPos[3];
            GetEntPropVector(flag, Prop_Data, "m_vecAbsOrigin", flagPos);
            FormatEx(marker, sizeof(marker), "%.0f units from the merc (type %d, status %d)", merc > 0 ? GetVectorDistance(flagPos, mercPos) : -1.0,
                GetEntProp(flag, Prop_Send, "m_nType"), GetEntProp(flag, Prop_Send, "m_nFlagStatus"));
        }
        // A flag a player is sent puts an intelligence icon on the HUD.
        if (roam || pressure)
        {
            int state = GetEdictFlags(flag);
            Result((state & FL_EDICT_DONTSEND) && !(state & FL_EDICT_ALWAYS) ? "PASS" : "FAIL", "marker-hidden", "the robots' marker %s players (edict state %x)", (state & FL_EDICT_DONTSEND) ? "is not sent to" : "is sent to", state);
        }
    }
    Info("%s after %.0f s: %d robots alive, %d left their spawn, farthest %.0f units, nearest to the merc %.0f units; pressure marker %s; %d roam markers",
        g_WaveCheck, StateSeconds(), alive, left, farthest, nearestMerc, marker, roamMarkers);
}

// Robots die a few per game frame, not all in one timer tick: each death runs
// the game's and Renown's death work, and a whole wave of it in one call can
// pass SourceMod's script time limit on a slow PC.
#define KILL_ROBOTS_PER_FRAME 2

// The next client the running kill pass hits, or 0 when no pass runs.
int g_KillNext;

void KillRobots()
{
    if (!g_KillNoted)
    {
        g_KillNoted = true;
        NoteBeforeKill(GetMerc());
        CivilianResult();
        ScaleResult();
    }
    if (g_KillNext == 0)
    {
        g_KillNext = 1;
        RequestFrame(Frame_KillRobots);
    }
}

public void Frame_KillRobots(any unused)
{
    if (!g_Running || g_State != State_Wave)
    {
        g_KillNext = 0;
        return;
    }
    int merc = GetMerc();
    int attacker = merc > 0 ? merc : 0;
    int hits;
    for (; g_KillNext <= MaxClients; g_KillNext++)
    {
        int client = g_KillNext;
        if (!IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != 3 || !IsPlayerAlive(client))
        {
            continue;
        }
        if (hits == KILL_ROBOTS_PER_FRAME)
        {
            RequestFrame(Frame_KillRobots);
            return;
        }
        SDKHooks_TakeDamage(client, attacker, attacker, 100000.0, DMG_BLAST);
        hits++;
    }
    g_KillNext = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "tank_boss")) != -1)
    {
        SDKHooks_TakeDamage(entity, attacker, attacker, 200000.0, DMG_BLAST);
    }
}

void NextWave()
{
    g_WaveIndex++;
    SetState(State_Between);
}

void RobotClassName(TFClassType class, char[] name, int maxlen)
{
    switch (class)
    {
        case TFClass_Scout: strcopy(name, maxlen, "scout");
        case TFClass_Soldier: strcopy(name, maxlen, "soldier");
        case TFClass_Pyro: strcopy(name, maxlen, "pyro");
        case TFClass_DemoMan: strcopy(name, maxlen, "demoman");
        case TFClass_Heavy: strcopy(name, maxlen, "heavy");
        case TFClass_Engineer: strcopy(name, maxlen, "engineer");
        case TFClass_Medic: strcopy(name, maxlen, "medic");
        case TFClass_Sniper: strcopy(name, maxlen, "sniper");
        case TFClass_Spy: strcopy(name, maxlen, "spy");
        default: strcopy(name, maxlen, "unknown");
    }
}
