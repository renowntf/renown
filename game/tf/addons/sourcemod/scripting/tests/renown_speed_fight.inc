#if defined _RENOWN_SPEED_FIGHT_INCLUDED
    #endinput
#endif
#define _RENOWN_SPEED_FIGHT_INCLUDED

// The speed measurement's fight: the stand-in mercs and how they play, and the
// robots that stay at 22. Included from renown_speed.sp.

// A call into renown.smx (renown/speed_mercs.inc); `text` only when set.
int CallRenown(const char[] name, const char[] text, int value)
{
    Handle renown = FindPluginByFile("renown.smx");
    Function call = renown != null ? GetFunctionByName(renown, name) : INVALID_FUNCTION;
    if (call == INVALID_FUNCTION)
    {
        Check("renown.smx is the speed build", false);
        return 0;
    }
    int result;
    Call_StartFunction(renown, call);
    if (text[0] != '\0')
    {
        Call_PushString(text);
    }
    Call_PushCell(value);
    Call_Finish(result);
    return result;
}

int CountMercs()
{
    int mercs;
    for (int client = 1; client <= MaxClients; client++)
    {
        mercs += g_Merc[client] && IsClientInGame(client) ? 1 : 0;
    }
    return mercs;
}

// Brings the stand-ins to `wanted`, with at most `most` new ones in one go.
// True when they are all there.
bool FillMercs(int wanted, int most)
{
    int mercs = CountMercs();
    for (int client = MaxClients; client >= 1 && mercs > wanted; client--)
    {
        if (g_Merc[client] && IsClientInGame(client))
        {
            KickClient(client, "fewer mercs");
            mercs--;
        }
    }
    // TF2 counts Renown's two standing Engineers in RED's slots: with 32 slots it
    // puts the last two mercs in spectator. The measurement wants them all.
    ConVar slots = FindConVar("tf_mvm_defenders_team_size");
    if (slots != null)
    {
        slots.IntValue = wanted + 2;
    }
    for (int joined = 0; joined < most && mercs < wanted; joined++)
    {
        char name[MAX_NAME_LENGTH];
        FormatEx(name, sizeof(name), "%s %d", MERC_NAME, ++g_MercNumber);
        int merc = CallRenown("RenownSpeed_AddMerc", name, g_Classes[mercs % sizeof(g_Classes)]);
        if (merc < 1)
        {
            Check("a stand-in joins", false);
            return true;
        }
        g_Merc[merc] = true;
        g_Yaw[merc] = float(merc * 37 % 360);
        mercs++;
    }
    return mercs >= wanted;
}

bool IsRobot(int client)
{
    return IsClientInGame(client) && !g_Merc[client] && IsFakeClient(client) && !IsClientSourceTV(client)
        && GetClientTeam(client) == view_as<int>(TFTeam_Blue) && IsPlayerAlive(client);
}

// Out of the spawn, where nothing hurts a robot.
bool IsRobotOut(int client)
{
    return !TF2_IsPlayerInCondition(client, TFCond_UberchargedHidden);
}

int CountRobots(bool remember)
{
    int robots;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRobot(client))
        {
            continue;
        }
        robots++;
        // Where robots walk is where the fight is: the stand-ins go there.
        if (remember && IsRobotOut(client) && (GetEntityFlags(client) & FL_ONGROUND) && (client + g_Seconds) % 4 == 0)
        {
            GetClientAbsOrigin(client, g_Spots[g_SpotNext]);
            g_SpotNext = (g_SpotNext + 1) % MAX_SPOTS;
            g_SpotCount = g_SpotCount < MAX_SPOTS ? g_SpotCount + 1 : MAX_SPOTS;
        }
    }
    return robots;
}

void PlaceMercs()
{
    int mercs;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_Merc[client] || !IsClientInGame(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        mercs++;
        if (g_SpotCount > 0)
        {
            TeleportEntity(client, g_Spots[(client * 7) % g_SpotCount], NULL_VECTOR, NULL_VECTOR);
        }
    }
    Note("%d of %d stand-ins moved in the last second", g_MercsMoved, mercs);
}

// Once a second: every stand-in is alive, hurt by nothing and out of no ammo,
// and the robots are at full health.
void KeepFight()
{
    g_MercsMoved = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client))
        {
            continue;
        }
        if (g_Merc[client])
        {
            if (!IsPlayerAlive(client))
            {
                TF2_RespawnPlayer(client);
                continue;
            }
            float origin[3];
            GetClientAbsOrigin(client, origin);
            g_MercsMoved += GetVectorDistance(origin, g_MercFrom[client]) > 8.0 ? 1 : 0;
            g_MercFrom[client] = origin;
            // DAMAGE_EVENTS_ONLY: a hit does all its work but takes no health.
            SetEntProp(client, Prop_Data, "m_takedamage", 1);
            SetEntProp(client, Prop_Data, "m_iAmmo", 200, 4, 1);
            SetEntProp(client, Prop_Data, "m_iAmmo", 200, 4, 2);
        }
        else if (IsRobot(client))
        {
            if (g_HookedRobot[client] != GetClientUserId(client))
            {
                g_HookedRobot[client] = GetClientUserId(client);
                SDKHook(client, SDKHook_OnTakeDamage, OnRobotDamage);
            }
            SetEntityHealth(client, GetEntProp(client, Prop_Data, "m_iMaxHealth"));
        }
    }
}

// The stand-ins' own shots do their work but hardly hurt, so that the number of
// kills does not follow the number of mercs.
public Action OnRobotDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (g_Hitting || attacker < 1 || attacker > MaxClients || !g_Merc[attacker] || damage <= 1.0)
    {
        return Plugin_Continue;
    }
    damage = 1.0;
    return Plugin_Changed;
}

// Every tick: a sure hit by each merc whose turn it is, twice a second each, and
// every 2 seconds the kill of the robot nearest to the hatch. The mercs take
// turns because people do not all hit in the same tick. Renown's own damage hooks
// see each hit (the last parameter: the hooks are not passed by).
void TickFight()
{
    g_HitTurn++;
    int robots[MAXPLAYERS + 1];
    int count = ListRobotsOut(robots);
    if (count == 0)
    {
        return;
    }
    bool kills = g_HitTurn % KILL_TICKS == 0;
    int killer;
    g_Hitting = true;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_Merc[client] || !IsClientInGame(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        if (killer == 0 || (client + g_HitTurn / KILL_TICKS) % 5 == 0)
        {
            killer = client;
        }
        int robot = robots[(client + g_HitTurn / HIT_TICKS) % count];
        if ((client + g_HitTurn) % HIT_TICKS == 0 && IsRobot(robot))
        {
            HitRobot(robot, client, 10.0);
        }
    }
    if (kills && killer != 0)
    {
        int nearest = FindRobotAtHatch(robots, count);
        if (IsRobot(nearest))
        {
            HitRobot(nearest, killer, 30000.0);
        }
    }
    g_Hitting = false;
}

void HitRobot(int robot, int merc, float damage)
{
    SDKHooks_TakeDamage(robot, merc, merc, damage, DMG_BULLET, GetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon"),
        NULL_VECTOR, NULL_VECTOR, false);
}

int ListRobotsOut(int[] robots)
{
    int count;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRobot(client) && IsRobotOut(client))
        {
            robots[count++] = client;
        }
    }
    return count;
}

int FindRobotAtHatch(const int[] robots, int count)
{
    float hatch[3], origin[3];
    bool hasHatch = ReadHatch(hatch);
    int nearest = robots[0];
    float nearestAway = -1.0;
    for (int index = 0; hasHatch && index < count; index++)
    {
        GetClientAbsOrigin(robots[index], origin);
        float away = GetVectorDistance(origin, hatch);
        if (nearestAway < 0.0 || away < nearestAway)
        {
            nearest = robots[index];
            nearestAway = away;
        }
    }
    return nearest;
}

bool ReadHatch(float hatch[3])
{
    int zone = FindEntityByClassname(-1, "func_capturezone");
    if (zone == -1)
    {
        return false;
    }
    float mins[3], maxs[3];
    GetEntPropVector(zone, Prop_Data, "m_vecAbsOrigin", hatch);
    GetEntPropVector(zone, Prop_Data, "m_vecMins", mins);
    GetEntPropVector(zone, Prop_Data, "m_vecMaxs", maxs);
    for (int axis = 0; axis < 3; axis++)
    {
        hatch[axis] += (mins[axis] + maxs[axis]) / 2.0;
    }
    return true;
}

// ---- The stand-ins' commands ------------------------------------------------

void PutCell(char[] bytes, int at, any value)
{
    for (int index = 0; index < 4; index++)
    {
        bytes[at + index] = (value >> (index * 8)) & 0xFF;
    }
}

// Every tick, as a real player's client sends it: each stand-in walks in a
// circle and fires. The game then runs the command as any player's, with
// OnPlayerRunCmd and the think hooks a client without commands never has.
// The bytes are TF2's CUserCmd on 32-bit Linux.
void SendMercCommands()
{
    if (g_ProcessCommands == null)
    {
        return;
    }
    char bytes[128];
    g_Command++;
    PutCell(bytes, 4, g_Command);
    PutCell(bytes, 8, GetGameTickCount());
    PutCell(bytes, 24, 300.0);
    // Half a second of every 4 without the trigger, as people do.
    PutCell(bytes, 36, IN_FORWARD | (g_Command % 264 < 231 ? IN_ATTACK : 0));
    PutCell(bytes, 52, g_Command * 7919 & 0x7FFFFFFF);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_Merc[client] || !IsClientInGame(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        g_Yaw[client] += 2.0;
        if (g_Yaw[client] > 180.0)
        {
            g_Yaw[client] -= 360.0;
        }
        PutCell(bytes, 16, g_Yaw[client]);
        SDKCall(g_ProcessCommands, client, bytes, 1, 1, 0, false);
    }
}
