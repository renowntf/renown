#if defined _RENOWN_CLASS_STATS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_STATS_TESTS_INCLUDED

// Self-tests for the class stats (class_stats.inc): the aim line, the swords
// and the keys held back, then every counter with stand-ins and TF2's own
// events and user messages (from weapons_jobs_server_tests.inc).

public void RenownTest_ClassStats()
{
    float start[3], look[3], point[3];
    look[0] = 1.0;
    point[0] = 100.0;
    AssertTrue("a point on the aim line", GetRenownAimDistance(start, look, 300.0, point) < 0.01);
    point[1] = 30.0;
    AssertTrue("a point beside the aim line", FloatAbs(GetRenownAimDistance(start, look, 300.0, point) - 30.0) < 0.01);
    point[0] = 340.0;
    AssertTrue("a point past the reach", FloatAbs(GetRenownAimDistance(start, look, 300.0, point) - 50.0) < 0.01);
    point[0] = -40.0;
    AssertTrue("a point behind the Heavy", FloatAbs(GetRenownAimDistance(start, look, 300.0, point) - 50.0) < 0.01);

    AssertTrue("the Eyelander takes heads", IsRenownHeadSword(132));
    AssertTrue("the Headtaker takes heads", IsRenownHeadSword(266));
    AssertTrue("Nessie's Nine Iron takes heads", IsRenownHeadSword(482));
    AssertTrue("the Festive Eyelander takes heads", IsRenownHeadSword(1082));
    AssertFalse("the Claidheamh Mor does not", IsRenownHeadSword(327));
    AssertFalse("no weapon does not", IsRenownHeadSword(-1));

    // An API that has not said it knows them gets the older stats alone.
    bool saved = g_RenownClassStatsTaken;
    g_RenownClassStatsTaken = true;
    AssertTrue("a known class stat is sent", IsRenownMvmStatSent(MvmStat_RobotsSapped));
    ForgetRenownClassStatsTaken();
    AssertFalse("not after a failed sync", IsRenownMvmStatSent(RENOWN_FIRST_CLASS_STAT));
    AssertTrue("the older stats always are", IsRenownMvmStatSent(MvmStat_HealthOnHit));
    g_RenownClassStatsTaken = saved;
}

// Each check notes what a counter grew by since the last one.
void NoteRenownClassStat(const char[] name, int client, RenownMvmStat stat, int expected)
{
    NoteRenownWeaponJob(name, g_MvmStats[client][stat], expected);
    g_MvmStats[client][stat] = 0;
}

void SetRenownClassStatClass(int client, TFClassType class)
{
    TF2_SetPlayerClass(client, class);
    TF2_RespawnPlayer(client);
}

// A robot's death by the merc with one of his weapons, into the counting.
void KillRenownClassStatRobot(int merc, int robot, int defindex)
{
    Event event = CreateEvent("player_death", true);
    event.SetInt("userid", GetClientUserId(robot));
    event.SetInt("attacker", GetClientUserId(merc));
    event.SetInt("weapon_def_index", defindex);
    CountRenownMvmRobotKill(merc, robot, event);
    event.Cancel();
}

int GetRenownClassStatWeaponIndex(int client, int slot)
{
    int weapon = GetPlayerWeaponSlot(client, slot);
    return weapon > MaxClients ? GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex") : -2;
}

// Tells the merc where a rocket broke, as TF2 does.
bool SendRenownClassStatShotDown(int merc, const float origin[3])
{
    UserMsg message = GetUserMessageId("BreakModelRocketDud");
    if (message == INVALID_MESSAGE_ID)
    {
        return false;
    }
    int players[1];
    float angles[3];
    players[0] = merc;
    BfWrite data = UserMessageToBfWrite(StartMessageEx(message, players, 1));
    data.WriteShort(0);
    data.WriteVecCoord(origin);
    data.WriteAngles(angles);
    EndMessage();
    return true;
}

void RunRenownClassStatJobs(int merc, int ally, int robot)
{
    int savedWave = g_RenownWaveCountingTest;
    g_RenownWaveCountingTest = 1;
    ResetRenownMvmStats(merc);
    RunRenownClassStatThrows(merc, robot);
    RunRenownClassStatBanner(merc, ally);
    RunRenownClassStatAirblast(merc, ally, robot);
    RunRenownClassStatKills(merc, robot);
    RunRenownClassStatMinigun(merc);
    ResetRenownMvmStats(merc);
    g_RenownWaveCountingTest = savedWave;
}

void RunRenownClassStatThrows(int merc, int robot)
{
    SetRenownClassStatClass(merc, TFClass_Scout);
    SendRenownWeaponJobMessage("PlayerJarated", merc, robot);
    SendRenownWeaponJobMessage("PlayerJarated", merc, merc);
    NoteRenownClassStat("class stat: one robot milked", merc, MvmStat_RobotsMilked, 1);
    NoteRenownClassStat("class stat: milk is not Jarate", merc, MvmStat_RobotsJarated, 0);
    g_RenownWaveCountingTest = 0;
    SendRenownWeaponJobMessage("PlayerJarated", merc, robot);
    g_RenownWaveCountingTest = 1;
    NoteRenownClassStat("class stat: nothing outside a wave", merc, MvmStat_RobotsMilked, 0);

    SetRenownClassStatClass(merc, TFClass_Sniper);
    SendRenownWeaponJobMessage("PlayerJarated", merc, robot);
    NoteRenownClassStat("class stat: one robot in Jarate", merc, MvmStat_RobotsJarated, 1);

    SetRenownClassStatClass(merc, TFClass_Pyro);
    SendRenownWeaponJobMessage("PlayerJarated", merc, robot);
    NoteRenownClassStat("class stat: gas is not milk", merc, MvmStat_RobotsMilked, 0);
    NoteRenownClassStat("class stat: gas is not Jarate", merc, MvmStat_RobotsJarated, 0);

    // The Red-Tape Recorder (810), by the Spy TF2 names on the robot.
    SetRenownClassStatClass(merc, TFClass_Spy);
    SetRenownWeaponJobLoadout(merc, 810);
    if (HasEntProp(robot, Prop_Send, "m_hStunner"))
    {
        SetEntPropEnt(robot, Prop_Send, "m_hStunner", merc);
        TF2_OnConditionAdded(robot, TFCond_Sapped);
        SetEntPropEnt(robot, Prop_Send, "m_hStunner", -1);
    }
    NoteRenownClassStat("class stat: one robot sapped", merc, MvmStat_RobotsSapped, 1);
}

void RunRenownClassStatBanner(int merc, int ally)
{
    SetRenownClassStatClass(merc, TFClass_Soldier);
    int user = GetClientUserId(merc);
    int other = GetClientUserId(ally);
    // As with weapon mastery off: the class stats do not need it.
    int savedSwitch = g_CvarWeaponMastery.IntValue;
    g_CvarWeaponMastery.SetInt(0);
    FireRenownWeaponJobEvent("deploy_buff_banner", "buff_owner", user);
    for (int pulse = 0; pulse < 3; pulse++)
    {
        FireRenownWeaponJobEvent("player_buff", "userid", other, "buff_owner", user);
        FireRenownWeaponJobEvent("player_buff", "userid", user, "buff_owner", user);
    }
    NoteRenownClassStat("class stat: one banner", merc, MvmStat_BannersDeployed, 1);
    NoteRenownClassStat("class stat: an ally once per banner", merc, MvmStat_AlliesBuffed, 1);
    FireRenownWeaponJobEvent("deploy_buff_banner", "buff_owner", user);
    FireRenownWeaponJobEvent("player_buff", "userid", other, "buff_owner", user);
    NoteRenownClassStat("class stat: the ally again with the next banner", merc, MvmStat_AlliesBuffed, 1);
    g_CvarWeaponMastery.SetInt(savedSwitch);
}

void RunRenownClassStatAirblast(int merc, int ally, int robot)
{
    SetRenownClassStatClass(merc, TFClass_Pyro);
    int user = GetClientUserId(merc);
    int enemy = GetClientUserId(robot);
    int projectile = MaxClients + 1;
    NoteRenownWeaponJob("TF2 knows object_deflected", FireRenownWeaponJobEvent("object_deflected", "userid", user, "ownerid", enemy, "weaponid", 22, "object_entindex", projectile), true);
    NoteRenownClassStat("class stat: one projectile reflected", merc, MvmStat_ProjectilesReflected, 1);
    NoteRenownClassStat("class stat: a rocket is no robot", merc, MvmStat_RobotsAirblasted, 0);
    FireRenownWeaponJobEvent("object_deflected", "userid", user, "ownerid", enemy, "object_entindex", robot);
    NoteRenownClassStat("class stat: one robot airblasted", merc, MvmStat_RobotsAirblasted, 1);
    FireRenownWeaponJobEvent("object_deflected", "userid", user, "ownerid", GetClientUserId(ally), "weaponid", 22, "object_entindex", projectile);
    NoteRenownClassStat("class stat: a robot's projectiles only", merc, MvmStat_ProjectilesReflected, 0);
}

void RunRenownClassStatKills(int merc, int robot)
{
    SetRenownClassStatClass(merc, TFClass_DemoMan);
    KillRenownClassStatRobot(merc, robot, 132);
    NoteRenownClassStat("class stat: one head", merc, MvmStat_HeadsCollected, 1);
    KillRenownClassStatRobot(merc, robot, GetRenownClassStatWeaponIndex(merc, 1));
    NoteRenownClassStat("class stat: one stickybomb kill", merc, MvmStat_StickybombKills, 1);
    KillRenownClassStatRobot(merc, robot, GetRenownClassStatWeaponIndex(merc, 0));
    NoteRenownClassStat("class stat: a pipe is no stickybomb", merc, MvmStat_StickybombKills, 0);
    NoteRenownClassStat("class stat: a pipe takes no head", merc, MvmStat_HeadsCollected, 0);

    SetRenownClassStatClass(merc, TFClass_Heavy);
    KillRenownClassStatRobot(merc, robot, GetRenownClassStatWeaponIndex(merc, 0));
    NoteRenownClassStat("class stat: one minigun kill", merc, MvmStat_MinigunKills, 1);
    KillRenownClassStatRobot(merc, robot, GetRenownClassStatWeaponIndex(merc, 1));
    NoteRenownClassStat("class stat: a shotgun is no minigun", merc, MvmStat_MinigunKills, 0);
}

// Still the Heavy of the kills above, with his minigun spinning.
void RunRenownClassStatMinigun(int merc)
{
    int minigun = GetPlayerWeaponSlot(merc, 0);
    if (minigun <= MaxClients || !HasEntProp(minigun, Prop_Send, "m_iWeaponState"))
    {
        NoteRenownWeaponJob("class stat: the Heavy has a minigun", false, true);
        return;
    }
    SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", minigun);
    SetEntProp(minigun, Prop_Send, "m_iWeaponState", RENOWN_CLASS_MINIGUN_SPINNING);
    float eye[3], angles[3], look[3], ahead[3], behind[3];
    GetClientEyePosition(merc, eye);
    GetClientEyeAngles(merc, angles);
    GetAngleVectors(angles, look, NULL_VECTOR, NULL_VECTOR);
    for (int axis = 0; axis < 3; axis++)
    {
        ahead[axis] = eye[axis] + look[axis] * 150.0;
        behind[axis] = eye[axis] - look[axis] * 150.0;
    }
    NoteRenownWeaponJob("TF2 knows BreakModelRocketDud", SendRenownClassStatShotDown(merc, ahead), true);
    NoteRenownClassStat("class stat: one rocket shot down", merc, MvmStat_ProjectilesDestroyed, 1);
    SendRenownClassStatShotDown(merc, behind);
    NoteRenownClassStat("class stat: not one behind him", merc, MvmStat_ProjectilesDestroyed, 0);
    SetEntProp(minigun, Prop_Send, "m_iWeaponState", 0);
    SendRenownClassStatShotDown(merc, ahead);
    NoteRenownClassStat("class stat: not with the minigun at rest", merc, MvmStat_ProjectilesDestroyed, 0);
}
