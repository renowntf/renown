#if defined _RENOWN_SELFTEST_EVENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_EVENTS_INCLUDED

// AOT self-test: game events.
// Included from renown_aot_selftest.sp.

// ---------------------------------------------------------------- events

public void Event_BeginWave(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || g_State != State_PreWave)
    {
        return;
    }
    WaveBegan(event.GetInt("wave_index"), event.GetInt("max_waves"), true);
}

// A wave is on: the game said so (announced), or the next wave of an endless
// run rolled in by itself.
void WaveBegan(int waveIndex, int maxWaves, bool announced)
{
    g_EventWave = waveIndex;
    float waited = StateSeconds();
    float readyAt = g_ReadyTakenAt;
    bool forced = g_Forced;
    bool toggled = g_Toggled;
    SetState(State_Wave);
    ResetSeasonWave();
    OnGauntletWaveBegan();
    DropWaveBegan();
    char readyCheck[48];
    FormatEx(readyCheck, sizeof(readyCheck), "%s ready-up", g_WaveCheck);
    if (!announced)
    {
        Info("wave %d/%d began by itself %.0f s after the last clear (endless MvM, game wave %d)", g_WaveIndex + 1, g_MaxWaves, waited + 6.0, waveIndex + 1);
        // The robots that are here already.
        for (int client = 1; client <= MaxClients; client++)
        {
            if (IsClientInGame(client) && IsFakeClient(client) && GetClientTeam(client) == 3 && IsPlayerAlive(client))
            {
                TrackRobot(client);
            }
        }
        return;
    }
    Info("wave %d/%d began (game wave index %d of %d)", g_WaveIndex + 1, g_MaxWaves, g_EventWave, maxWaves);
    if (IsQueueEntry())
    {
        // Nobody readied by hand: the queue's own result.
        QueueWaveBegan(waited, forced);
    }
    else if (forced)
    {
        Result("FAIL", readyCheck, "the merc readied up and the wave did not start in 40 s; the test forced the start");
    }
    else if (toggled)
    {
        Result("FAIL", readyCheck, "the wave started only after the merc un-readied and readied again (%.0f s); a player would have to press F4 twice", waited);
    }
    else
    {
        Result("PASS", readyCheck, "the wave started %.0f s after the game took the merc's ready (%.0f s after the test began readying)", readyAt > 0.0 ? waited - readyAt : 0.0, waited - 2.0);
        CheckLiveReady();
    }
    if (g_EventWave != g_WaveIndex)
    {
        Result("WARN", g_WaveCheck, "the game started wave index %d instead of %d", g_EventWave, g_WaveIndex);
    }
}

public void Event_WaveComplete(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || g_State != State_Wave)
    {
        return;
    }
    float seconds = StateSeconds();
    g_WavesRun++;
    char problems[256];
    if (g_OtherModels > 0)
    {
        Format(problems, sizeof(problems), "%s; %d robots without a robot model", problems, g_OtherModels);
    }
    int checked = g_Moved + g_Stuck;
    if (g_Stuck > 0)
    {
        Format(problems, sizeof(problems), "%s; %d of %d stayed at their spawn (%s)", problems, g_Stuck, checked, g_StuckClasses);
    }
    // The bomb, or the map's intel on an AOT map, is the robots' objective.
    // The flags Renown made (the robots' markers) are not.
    if (g_FlagPickups > 0 || g_FlagCaptures > 0)
    {
        Format(problems, sizeof(problems), "%s; robots picked up a flag Renown made %d times; flags captured %d", problems, g_FlagPickups, g_FlagCaptures);
    }

    // A robot Spy waits cloaked at its spawn until TF2 finds a hidden place near a
    // merc to put it, so a wave of Spies is not one that cannot get out. They stay
    // in the line above, as a warning.
    int walkers = checked - g_StuckSpies;
    bool stuckFail = walkers >= 4 && (g_Stuck - g_StuckSpies) * 2 > walkers;
    bool modelFail = g_Spawned > 0 && g_OtherModels * 2 > g_Spawned;
    char level[8];
    if (stuckFail || modelFail)
    {
        strcopy(level, sizeof(level), "FAIL");
    }
    else
    {
        strcopy(level, sizeof(level), problems[0] != '\0' ? "WARN" : "PASS");
        g_WavesPassed++;
    }
    Result(level, g_WaveCheck, "%d robots (%d kinds, %d giants, %d tanks, %d busters), %d killed, %d cash drops, %d of %d watched left their spawn, bomb or intel taken %d times, %.0f s%s",
        g_Spawned, g_WaveNames.Size, g_Giants, g_Tanks, g_Busters, g_Killed, g_Currency, g_Moved, checked, g_BombPickups, seconds, problems);
    ArrivalResult();
    SeasonResult();
    DropWaveResult(g_WaveCheck);
    QueueModesWaveCheck(g_WaveCheck, g_Killed, g_Currency);
    // The next break's queue, set before it can ready anyone.
    OnQueueWaveComplete(g_WaveIndex);
    NextWave();
}

public void Event_WaveFailed(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || g_State != State_Wave)
    {
        return;
    }
    g_WaveFailedTick = GetGameTickCount();
    g_WavesRun++;
    if (IsGauntletWipeExpected())
    {
        g_WavesPassed++;
        Result("PASS", g_WaveCheck, "the Gauntlet squad wiped after %.0f s, as the test made it; the wave starts again", StateSeconds());
        NextWave();
        return;
    }
    Result("FAIL", g_WaveCheck, "wave failed after %.0f s (robots won): %d spawned, %d killed, intel pickups %d, captures %d", StateSeconds(), g_Spawned, g_Killed, g_FlagPickups, g_FlagCaptures);
    ArrivalResult();
    SeasonResult();
    DropWaveResult(g_WaveCheck);
    NextWave();
}

public void Event_PlayerSpawn(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || g_State != State_Wave)
    {
        return;
    }
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client <= 0 || !IsFakeClient(client) || event.GetInt("team") != 3)
    {
        return;
    }
    NoteRobotBirth(client);
    CreateTimer(0.3, Timer_RobotSpawned, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RobotSpawned(Handle timer, int userid)
{
    int client = GetClientOfUserId(userid);
    if (client <= 0 || !IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != 3 || g_State != State_Wave)
    {
        return Plugin_Stop;
    }
    TrackRobot(client);
    return Plugin_Stop;
}

// A mission with "EventPopfile Halloween" sends zombies: TF2 gives each robot
// the human model of its own class, with a zombie skin. On any other mission a
// human model is a fault.
bool IsZombieRobotModel(int client, const char[] model)
{
    static const char names[][] = { "", "scout", "sniper", "soldier", "demo", "medic", "heavy", "pyro", "spy", "engineer" };
    int class = view_as<int>(TF2_GetPlayerClass(client));
    if (ObjectiveProp("m_nMvMEventPopfileType") != 1 || class < 1 || class >= sizeof(names))
    {
        return false;
    }
    char expected[PLATFORM_MAX_PATH];
    FormatEx(expected, sizeof(expected), "models/player/%s.mdl", names[class]);
    return StrEqual(model, expected, false);
}

void TrackRobot(int client)
{
    g_Spawned++;
    char robotName[64];
    GetClientName(client, robotName, sizeof(robotName));
    g_WaveNames.SetValue(robotName, 1);
    if (HasEntProp(client, Prop_Send, "m_bIsMiniBoss") && GetEntProp(client, Prop_Send, "m_bIsMiniBoss"))
    {
        g_Giants++;
    }
    if (StrContains(robotName, "Sentry Buster", false) != -1)
    {
        g_Busters++;
    }
    char model[PLATFORM_MAX_PATH];
    GetClientModel(client, model, sizeof(model));
    if (StrContains(model, "models/bots/", false) == 0 || IsZombieRobotModel(client, model))
    {
        g_RobotModels++;
    }
    else
    {
        g_OtherModels++;
        if (g_OtherModels <= 3)
        {
            Info("robot %s has model %s", robotName, model);
        }
    }
    GetClientAbsOrigin(client, g_SpawnPos[client]);
    g_SpawnAt[client] = GetEngineTime();
    g_Tracked[client] = true;
    NoteScaleRobot(client);
}

public void Event_PlayerDeath(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || g_State != State_Wave)
    {
        return;
    }
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0 && IsClientInGame(client) && IsFakeClient(client) && GetClientTeam(client) == 3)
    {
        g_Killed++;
        g_Tracked[client] = false;
    }
}

public void Event_FlagEvent(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || g_State != State_Wave)
    {
        return;
    }
    int client = event.GetInt("player");
    if (client <= 0 || client > MaxClients || !IsClientInGame(client) || GetClientTeam(client) != 3)
    {
        return;
    }
    int type = event.GetInt("eventtype");
    if (type != 1 && type != 2)
    {
        return;
    }
    // Which flag: the robots' own bomb (BLU), the map's intel, or one a
    // plugin made, named by its targetname.
    int held = -1;
    int flag = -1;
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        if (GetEntPropEnt(flag, Prop_Send, "m_hOwnerEntity") == client)
        {
            held = flag;
            break;
        }
    }
    // The robots' objective is the map's own: the BLU bomb, or RED's intel
    // on a CTF map run as AOT. The flags Renown made (the
    // robots' markers) or AOT's robot marker are never theirs to
    // carry.
    char heldName[64];
    if (held != -1)
    {
        GetEntPropString(held, Prop_Data, "m_iName", heldName, sizeof(heldName));
    }
    // A Player Destruction bottle or a Robot Destruction core (flag types 6
    // and 5) is the map's own pickup, not the bomb: robots on pd_watergate
    // pick up the bottles players drop.
    int heldType = held != -1 ? GetEntProp(held, Prop_Send, "m_nType") : -1;
    bool bomb = held != -1 && heldType != 5 && heldType != 6 && strncmp(heldName, "renown_", 7) != 0 && !StrEqual(heldName, "aot_robot_marker");
    if (type == 2)
    {
        g_FlagCaptures++;
    }
    else if (bomb)
    {
        g_BombPickups++;
        NoteSeasonBomb(held);
        return;
    }
    else
    {
        g_FlagPickups++;
    }
    if (held != -1 && (type == 2 || g_FlagPickups <= 3))
    {
        char target[64];
        GetEntPropString(held, Prop_Data, "m_iName", target, sizeof(target));
        char robotName[64];
        GetClientName(client, robotName, sizeof(robotName));
        Info("robot %s %s flag \"%s\" (team %d)", robotName, type == 1 ? "picked up" : "captured", target, GetEntProp(held, Prop_Send, "m_iTeamNum"));
    }
}

// What the game itself says the merc picked up, to tell a pack that was never
// picked up from a pickup Renown did not count.
public void Event_PickupCurrency(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running)
    {
        return;
    }
    int merc = GetClientOfUserId(g_MercUserId);
    if (merc > 0 && event.GetInt("player") == merc)
    {
        g_GamePickups++;
        g_GameCredits += event.GetInt("currency");
    }
}

public void OnEntityCreated(int entity, const char[] classname)
{
    if (!g_Running || g_State != State_Wave)
    {
        return;
    }
    NoteDroppedWeapon(classname);
    if (strncmp(classname, "item_currencypack", 17) == 0)
    {
        g_Currency++;
        NoteSeasonCash(entity);
        BringPack(entity);
    }
    else if (StrEqual(classname, "tank_boss"))
    {
        g_Tanks++;
    }
}
