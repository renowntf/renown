#if defined _RENOWN_WEAPONS_JOBS_SERVER_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_SERVER_TESTS_INCLUDED

// Weapon mastery: every item job with stand-ins and TF2's own events, user
// messages and conditions. Included from weapons_jobs_tests.inc.

#include "renown/sentry_spawn_tests.inc"

public void RenownTest_WeaponJobsLive()
{
    // The test server has sv_cheats on, which pauses all counting: count
    // as with cheats off for the length of the test.
    bool savedPaused = g_RenownProgressPaused;
    int savedSwitch = g_CvarWeaponMastery.IntValue;
    g_RenownProgressPaused = false;
    FreeRenownWeaponJobSlots();
    g_CvarWeaponMastery.SetInt(1);
    bool active = IsRenownWeaponMasteryActive();
    bool savedWave = g_LiveWaveRunning;
    g_WeaponJobTestCount = 0;
    g_LiveWaveRunning = true;
    int merc = CreateRenownWeaponJobClient("Renown Test Merc Jobs", TFTeam_Red, TFClass_Soldier);
    int ally = CreateRenownWeaponJobClient("Renown Test Ally Jobs", TFTeam_Red, TFClass_Scout);
    int robot = CreateRenownWeaponJobClient("Renown Test Robot Jobs", TFTeam_Blue, TFClass_Heavy);
    bool made = merc > 0 && ally > 0 && robot > 0;
    bool mercCounts = made && GetRenownWeaponRecord(merc) != -1;
    bool robotIsRobot = made && IsRenownWeaponRobot(robot) && GetRenownWeaponRecord(robot) == -1;
    bool ready = mercCounts && robotIsRobot;
    if (ready)
    {
        RunRenownWeaponJobEffects(merc, robot);
        RunRenownWeaponJobJumps(merc, robot);
        RunRenownWeaponJobEvents(merc, ally, robot);
        RunRenownWeaponJobMessages(merc, robot);
        RunRenownWeaponJobEngineer(merc, robot);
        RunRenownWeaponJobHealth(merc, ally, robot);
        RunRenownWeaponJobHealers(merc, ally);
        // What the same events count for the class stats (class_stats.inc).
        RunRenownClassStatJobs(merc, ally, robot);
        RunRenownWeaponJobRevolver(merc, robot);
        RunRenownWeaponJobTank(merc);
    }
    g_LiveWaveRunning = savedWave;
    KickRenownWeaponJobClient(merc);
    KickRenownWeaponJobClient(ally);
    KickRenownWeaponJobClient(robot);
    ResetRenownWeaponRecords();
    g_RenownProgressPaused = savedPaused;
    g_CvarWeaponMastery.SetInt(savedSwitch);

    AssertTrue("weapon mastery is on", active);
    AssertTrue("three stand-ins joined", made);
    AssertTrue("the stand-in merc counts", mercCounts);
    AssertTrue("the stand-in robot is a robot", robotIsRobot);
    int count = g_WeaponJobTestCount;
    for (int index = 0; index < count && index < RENOWN_WMJ_TEST_MAX_CHECKS; index++)
    {
        AssertEq(g_WeaponJobTestNames[index], g_WeaponJobTestFound[index], g_WeaponJobTestExpected[index]);
    }
    AssertTrue("every check was noted", count > 0 && count <= RENOWN_WMJ_TEST_MAX_CHECKS);
}

void KickRenownWeaponJobClient(int client)
{
    if (client > 0 && IsClientInGame(client))
    {
        ResetRenownWeaponJobsClient(client);
        g_TfLoadoutCount[client] = 0;
        KickClient(client, "Renown test");
    }
}

// Charges, drinks, parachutes, rocket packs and watches, through the
// plugin's condition forwards.
void RunRenownWeaponJobEffects(int merc, int robot)
{
    // Chargin' Targe (131).
    SetRenownWeaponJobLoadout(merc, 131, 18);
    KillRenownWeaponJobRobot(merc, robot, "demoshield", 131, 0, TF_CUSTOM_CHARGE_IMPACT);
    NoteRenownWeaponJobCount("targe: a kill before any charge", merc, 131, RENOWN_WM_BOOSTED, 0);
    TF2_OnConditionAdded(merc, TFCond_Charging);
    NoteRenownWeaponJobCount("targe: one charge", merc, 131, RENOWN_WM_USES, 1);
    NoteRenownWeaponJobCount("the other weapon gets none", merc, 18, RENOWN_WM_USES, 0);
    KillRenownWeaponJobRobot(merc, robot, "demoshield", 131, 0, TF_CUSTOM_CHARGE_IMPACT);
    NoteRenownWeaponJobCount("targe: a bash kill", merc, 131, RENOWN_WM_BOOSTED, 1);
    KillRenownWeaponJobRobot(merc, robot, "tf_projectile_rocket", 18);
    NoteRenownWeaponJobCount("targe: not a rocket", merc, 131, RENOWN_WM_BOOSTED, 1);
    KillRenownWeaponJobRobot(merc, robot, "shovel", GetRenownWeaponEntityDefindex(GetPlayerWeaponSlot(merc, 2)));
    NoteRenownWeaponJobCount("targe: a melee kill", merc, 131, RENOWN_WM_BOOSTED, 2);
    TF2_OnConditionRemoved(merc, TFCond_Charging);
    KillRenownWeaponJobRobot(merc, robot, "demoshield", 131, 0, TF_CUSTOM_CHARGE_IMPACT);
    NoteRenownWeaponJobCount("targe: the blow as it ends", merc, 131, RENOWN_WM_BOOSTED, 3);
    g_WeaponEffectEndedAt[merc][WeaponEffect_Charge] -= 1.0;
    KillRenownWeaponJobRobot(merc, robot, "demoshield", 131, 0, TF_CUSTOM_CHARGE_IMPACT);
    NoteRenownWeaponJobCount("targe: a second later", merc, 131, RENOWN_WM_BOOSTED, 3);
    g_LiveWaveRunning = false;
    TF2_OnConditionAdded(merc, TFCond_Charging);
    g_LiveWaveRunning = true;
    NoteRenownWeaponJobCount("targe: no use outside a wave", merc, 131, RENOWN_WM_USES, 1);

    // Crit-a-Cola (163).
    SetRenownWeaponJobLoadout(merc, 163);
    TF2_OnConditionAdded(merc, TFCond_CritCola);
    NoteRenownWeaponJobCount("cola: one can", merc, 163, RENOWN_WM_USES, 1);
    KillRenownWeaponJobRobot(merc, robot, "scattergun", 13, 1);
    KillRenownWeaponJobRobot(merc, robot, "scattergun", 13, 0);
    NoteRenownWeaponJobCount("cola: the mini-crit kill only", merc, 163, RENOWN_WM_BOOSTED, 1);
    TF2_OnConditionRemoved(merc, TFCond_CritCola);
    KillRenownWeaponJobRobot(merc, robot, "scattergun", 13, 1);
    NoteRenownWeaponJobCount("cola: nothing after the can", merc, 163, RENOWN_WM_BOOSTED, 1);

    // The steak (311): the same mini-crits, but a use is a meal.
    SetRenownWeaponJobLoadout(merc, 311);
    TF2_OnConditionAdded(merc, TFCond_CritCola);
    KillRenownWeaponJobRobot(merc, robot, "fists", 5, 1);
    NoteRenownWeaponJobCount("steak: no use from the effect", merc, 311, RENOWN_WM_USES, 0);
    NoteRenownWeaponJobCount("steak: the mini-crit kill", merc, 311, RENOWN_WM_BOOSTED, 1);

    // Bonk! (46), B.A.S.E. Jumper (1101), Thermal Thruster (1179).
    SetRenownWeaponJobLoadout(merc, 46);
    TF2_OnConditionAdded(merc, TFCond_Bonked);
    NoteRenownWeaponJobCount("bonk: one can", merc, 46, RENOWN_WM_USES, 1);
    SetRenownWeaponJobLoadout(merc, 1101);
    TF2_OnConditionAdded(merc, TFCond_Parachute);
    KillRenownWeaponJobRobot(merc, robot, "tf_projectile_rocket", 18);
    TF2_OnConditionRemoved(merc, TFCond_Parachute);
    KillRenownWeaponJobRobot(merc, robot, "tf_projectile_rocket", 18);
    NoteRenownWeaponJobCount("parachute: opened once", merc, 1101, RENOWN_WM_USES, 1);
    NoteRenownWeaponJobCount("parachute: the kill under it", merc, 1101, RENOWN_WM_BOOSTED, 1);
    SetRenownWeaponJobLoadout(merc, 1179);
    NoteRenownWeaponJob("TF2 knows rocketpack_launch", FireRenownWeaponJobEvent("rocketpack_launch", "userid", GetClientUserId(merc)), true);
    TF2_OnConditionAdded(merc, TFCond_RocketPack);
    KillRenownWeaponJobRobot(merc, robot, "flamethrower", 21);
    NoteRenownWeaponJobCount("rocket pack: one launch", merc, 1179, RENOWN_WM_USES, 1);
    NoteRenownWeaponJobCount("rocket pack: the kill in flight", merc, 1179, RENOWN_WM_BOOSTED, 1);

    // The Invis Watch (30), with a Dead Ringer (59), which is no cloak job.
    SetRenownWeaponJobLoadout(merc, 30, 59);
    TF2_OnConditionAdded(merc, TFCond_Cloaked);
    KillRenownWeaponJobRobot(merc, robot, "knife", 4);
    NoteRenownWeaponJobCount("watch: one cloak", merc, 30, RENOWN_WM_USES, 1);
    NoteRenownWeaponJobCount("watch: no kill while cloaked", merc, 30, RENOWN_WM_BOOSTED, 0);
    TF2_OnConditionRemoved(merc, TFCond_Cloaked);
    KillRenownWeaponJobRobot(merc, robot, "knife", 4);
    g_WeaponEffectEndedAt[merc][WeaponEffect_Cloak] -= 6.0;
    KillRenownWeaponJobRobot(merc, robot, "knife", 4);
    NoteRenownWeaponJobCount("watch: a kill within 5 seconds", merc, 30, RENOWN_WM_BOOSTED, 1);
    NoteRenownWeaponJobCount("the Dead Ringer gets no cloak", merc, 59, RENOWN_WM_USES, 0);

    // A robot's own conditions count for nobody.
    g_TfLoadoutDefindex[robot][0] = 131;
    g_TfLoadoutCount[robot] = 1;
    TF2_OnConditionAdded(robot, TFCond_Charging);
    NoteRenownWeaponJob("a robot's charge is not followed", g_WeaponEffectUp[robot][WeaponEffect_Charge], false);
    g_TfLoadoutCount[robot] = 0;
}

void RunRenownWeaponJobJumps(int merc, int robot)
{
    // Gunboats (133) with a Rocket Jumper (237).
    SetRenownWeaponJobLoadout(merc, 133, 237);
    int user = GetClientUserId(merc);
    NoteRenownWeaponJob("TF2 knows rocket_jump", FireRenownWeaponJobEvent("rocket_jump", "userid", user), true);
    TF2_AddCondition(merc, TFCond_BlastJumping);
    KillRenownWeaponJobRobot(merc, robot, "tf_projectile_rocket", 18);
    FireRenownWeaponJobEvent("rocket_jump", "userid", user);
    NoteRenownWeaponJobCount("gunboats: a second blast in the air is the same jump", merc, 133, RENOWN_WM_USES, 1);
    NoteRenownWeaponJobCount("rocket jumper: the same jump", merc, 237, RENOWN_WM_USES, 1);
    NoteRenownWeaponJobCount("gunboats: a kill in the air", merc, 133, RENOWN_WM_BOOSTED, 1);
    TF2_RemoveCondition(merc, TFCond_BlastJumping);
    KillRenownWeaponJobRobot(merc, robot, "mantreads", 444, 0, TF_CUSTOM_BOOTS_STOMP);
    NoteRenownWeaponJobCount("gunboats: the stomp of the landing", merc, 133, RENOWN_WM_BOOSTED, 2);
    TF2_OnConditionRemoved(merc, TFCond_BlastJumping);
    KillRenownWeaponJobRobot(merc, robot, "tf_projectile_rocket", 18);
    NoteRenownWeaponJobCount("gunboats: not on the ground", merc, 133, RENOWN_WM_BOOSTED, 2);
    FireRenownWeaponJobEvent("rocket_jump", "userid", user);
    NoteRenownWeaponJobCount("gunboats: the next jump", merc, 133, RENOWN_WM_USES, 2);

    // Sticky Jumper (265).
    SetRenownWeaponJobLoadout(merc, 265);
    NoteRenownWeaponJob("TF2 knows sticky_jump", FireRenownWeaponJobEvent("sticky_jump", "userid", user), true);
    FireRenownWeaponJobEvent("rocket_jump", "userid", user);
    NoteRenownWeaponJobCount("sticky jumper: its own jumps only", merc, 265, RENOWN_WM_USES, 1);
}

void RunRenownWeaponJobEvents(int merc, int ally, int robot)
{
    int user = GetClientUserId(merc);
    // The Buff Banner (129): the Soldier's secondary becomes one.
    int banner = GetPlayerWeaponSlot(merc, 1);
    SetRenownWeaponJobLoadout(merc, 129);
    NoteRenownWeaponJob("a Soldier has a secondary", banner > MaxClients, true);
    if (banner > MaxClients)
    {
        SetEntProp(banner, Prop_Send, "m_iItemDefinitionIndex", 129);
    }
    for (int pulse = 0; pulse < 3; pulse++)
    {
        NoteRenownWeaponJob("TF2 knows player_buff", FireRenownWeaponJobEvent("player_buff", "userid", GetClientUserId(ally), "buff_owner", user), true);
        FireRenownWeaponJobEvent("player_buff", "userid", user, "buff_owner", user);
    }
    NoteRenownWeaponJobCount("banner: an ally once, its owner never", merc, 129, RENOWN_WM_ALLIES, 1);
    FireRenownWeaponJobEvent("deploy_buff_banner", "buff_owner", user);
    FireRenownWeaponJobEvent("player_buff", "userid", GetClientUserId(ally), "buff_owner", user);
    NoteRenownWeaponJobCount("banner: again when blown again", merc, 129, RENOWN_WM_ALLIES, 2);

    // The Gas Passer (1180): the douser's, whoever lit it.
    SetRenownWeaponJobLoadout(merc, 1180);
    NoteRenownWeaponJob("TF2 knows gas_doused_player_ignited", FireRenownWeaponJobEvent("gas_doused_player_ignited", "igniter", ally, "douser", merc, "victim", robot), true);
    FireRenownWeaponJobEvent("gas_doused_player_ignited", "igniter", ally, "douser", merc, "victim", ally);
    NoteRenownWeaponJobCount("gas: a robot, not a merc", merc, 1180, RENOWN_WM_COVERED, 1);

    // The Dead Ringer (59).
    SetRenownWeaponJobLoadout(merc, 59);
    NoteRenownWeaponJob("TF2 knows deadringer_cheat_death", FireRenownWeaponJobEvent("deadringer_cheat_death", "spy", user, "attacker", GetClientUserId(robot)), true);
    NoteRenownWeaponJob("TF2 knows damage_mitigated", FireRenownWeaponJobEvent("damage_mitigated", "mitigator", user, "damaged", user, "amount", 120, "itemdefindex", 59), true);
    FireRenownWeaponJobEvent("damage_mitigated", "mitigator", user, "damaged", user, "amount", 70, "itemdefindex", 18);
    NoteRenownWeaponJobCount("dead ringer: a death cheated", merc, 59, RENOWN_WM_SAVES, 1);
    NoteRenownWeaponJobCount("dead ringer: damage kept off", merc, 59, RENOWN_WM_BLOCKED, 120);

    // Bonk! (46).
    SetRenownWeaponJobLoadout(merc, 46);
    NoteRenownWeaponJob("TF2 knows damage_prevented", FireRenownWeaponJobEvent("damage_prevented", "preventor", merc, "victim", merc, "amount", 340, "condition", view_as<int>(TFCond_Bonked)), true);
    FireRenownWeaponJobEvent("damage_prevented", "preventor", merc, "victim", merc, "amount", 50, "condition", view_as<int>(TFCond_Ubercharged));
    NoteRenownWeaponJobCount("bonk: damage dodged", merc, 46, RENOWN_WM_BLOCKED, 340);

    // The Red-Tape Recorder (810), by the Spy TF2 names on the robot.
    SetRenownWeaponJobLoadout(merc, 810);
    TF2_OnConditionAdded(robot, TFCond_Sapped);
    NoteRenownWeaponJobCount("sapper: nobody's sap", merc, 810, RENOWN_WM_COVERED, 0);
    bool named = HasEntProp(robot, Prop_Send, "m_hStunner");
    NoteRenownWeaponJob("TF2 has m_hStunner", named, true);
    if (named)
    {
        SetEntPropEnt(robot, Prop_Send, "m_hStunner", merc);
        TF2_OnConditionAdded(robot, TFCond_Sapped);
        SetEntPropEnt(robot, Prop_Send, "m_hStunner", -1);
    }
    NoteRenownWeaponJobCount("sapper: one robot", merc, 810, RENOWN_WM_COVERED, 1);
}

void RunRenownWeaponJobMessages(int merc, int robot)
{
    // Jarate (58), Mad Milk (222), then a Gas Passer, whose cloud sends the
    // same message.
    SetRenownWeaponJobLoadout(merc, 58);
    NoteRenownWeaponJob("TF2 knows PlayerJarated", SendRenownWeaponJobMessage("PlayerJarated", merc, robot), true);
    SendRenownWeaponJobMessage("PlayerJarated", merc, merc);
    NoteRenownWeaponJobCount("jarate: the robot, not a merc", merc, 58, RENOWN_WM_COVERED, 1);
    SetRenownWeaponJobLoadout(merc, 222);
    SendRenownWeaponJobMessage("PlayerJarated", merc, robot);
    NoteRenownWeaponJobCount("milk: the robot", merc, 222, RENOWN_WM_COVERED, 1);
    SetRenownWeaponJobLoadout(merc, 1180);
    SendRenownWeaponJobMessage("PlayerJarated", merc, robot);
    NoteRenownWeaponJobCount("gas: not before it burns", merc, 1180, RENOWN_WM_COVERED, 0);

    // The Razorback (57): the robot Spy first, then who wore it.
    SetRenownWeaponJobLoadout(merc, 57);
    NoteRenownWeaponJob("TF2 knows PlayerShieldBlocked", SendRenownWeaponJobMessage("PlayerShieldBlocked", robot, merc), true);
    NoteRenownWeaponJobCount("razorback: one backstab", merc, 57, RENOWN_WM_SAVES, 1);
}

void RunRenownWeaponJobEngineer(int merc, int robot)
{
    // The construction PDA (25) and the Wrangler (140).
    int user = GetClientUserId(merc);
    SetRenownWeaponJobLoadout(merc, 25, 140);
    KillRenownWeaponJobRobot(merc, robot, "obj_sentrygun2");
    KillRenownWeaponJobRobot(merc, robot, "wrangler_kill");
    KillRenownWeaponJobRobot(merc, robot, "shotgun_primary", 9);
    NoteRenownWeaponJobCount("PDA: both sentry kills", merc, 25, RENOWN_WM_SENTRY_KILLS, 2);
    NoteRenownWeaponJobCount("wrangler: the steered one", merc, 140, RENOWN_WM_SENTRY_KILLS, 1);
    FireRenownWeaponJobEvent("player_builtobject", "userid", user, "object", view_as<int>(TFObject_Sentry));
    FireRenownWeaponJobEvent("player_builtobject", "userid", user, "object", view_as<int>(TFObject_Sapper));
    g_LiveWaveRunning = false;
    FireRenownWeaponJobEvent("player_builtobject", "userid", user, "object", view_as<int>(TFObject_Sentry));
    g_LiveWaveRunning = true;
    NoteRenownWeaponJobCount("PDA: one building in the wave, no sapper", merc, 25, RENOWN_WM_USES, 1);

    // The Gunslinger (142).
    SetRenownWeaponJobLoadout(merc, 142);
    KillRenownWeaponJobRobot(merc, robot, "obj_minisentry");
    KillRenownWeaponJobRobot(merc, robot, "obj_sentrygun");
    NoteRenownWeaponJobCount("gunslinger: its mini-sentry", merc, 142, RENOWN_WM_SENTRY_KILLS, 1);

    // Repair with the wrench in hand, which an Engineer has.
    TF2_SetPlayerClass(merc, TFClass_Engineer);
    TF2_RespawnPlayer(merc);
    int wrench = GetPlayerWeaponSlot(merc, 2);
    int defindex = GetRenownWeaponEntityDefindex(wrench);
    SetRenownWeaponJobLoadout(merc, defindex);
    NoteRenownWeaponJob("an Engineer has a wrench", GetRenownWeaponItem(defindex), RENOWN_WMI_WRENCH);
    if (wrench > MaxClients)
    {
        SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", GetPlayerWeaponSlot(merc, 0));
        FireRenownWeaponJobEvent("building_healed", "healer", merc, "amount", 40);
        SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", wrench);
        FireRenownWeaponJobEvent("building_healed", "healer", merc, "amount", 100);
    }
    NoteRenownWeaponJobCount("wrench: the repair with it in hand", merc, defindex, RENOWN_WM_REPAIRED, 100);

    // While he is an Engineer: his carried sentry in the spawn room (#61).
    RunRenownSentrySpawnChecks(merc);
}

void RunRenownWeaponJobHealth(int merc, int ally, int robot)
{
    // The Cozy Camper (642).
    int user = GetClientUserId(merc);
    SetRenownWeaponJobLoadout(merc, 642);
    FireRenownWeaponJobEvent("player_healed", "healer", user, "patient", user, "amount", 4);
    NoteRenownWeaponJobCount("camper: his own healing", merc, 642, RENOWN_WM_HEALING, 4);

    // Darwin's Danger Shield (231): as much as the fire he took.
    SetRenownWeaponJobLoadout(merc, 231);
    int attacker = robot;
    int inflictor = robot;
    float damage = 30.0;
    int type = DMG_BURN;
    SetEntityHealth(merc, 100);
    OnRenownWeaponFireDamage(merc, attacker, inflictor, damage, type);
    SetEntityHealth(merc, 85);
    OnRenownWeaponFireDamagePost(merc, robot, robot, 15.0, DMG_BURN);
    type = DMG_BULLET;
    OnRenownWeaponFireDamage(merc, attacker, inflictor, damage, type);
    SetEntityHealth(merc, 60);
    OnRenownWeaponFireDamagePost(merc, robot, robot, 25.0, DMG_BULLET);
    NoteRenownWeaponJobCount("danger shield: fire, not bullets", merc, 231, RENOWN_WM_BLOCKED, 15);

    // A Heavy's Sandvich (42).
    TF2_SetPlayerClass(merc, TFClass_Heavy);
    TF2_RespawnPlayer(merc);
    SetRenownWeaponJobLoadout(merc, 42);
    FireRenownWeaponJobEvent("player_healed", "healer", user, "patient", GetClientUserId(ally), "amount", 50);
    NoteRenownWeaponJobCount("sandvich: thrown to an ally", merc, 42, RENOWN_WM_HEALING, 50);
    g_WeaponMealDefindex[merc] = 42;
    g_WeaponMealHealed[merc] = 0;
    SetEntityHealth(merc, 100);
    OnRenownWeaponMealThink(merc);
    SetEntityHealth(merc, 175);
    OnRenownWeaponMealThinkPost(merc);
    TF2_OnConditionRemoved(merc, TFCond_Taunting);
    NoteRenownWeaponJobCount("sandvich: one bite", merc, 42, RENOWN_WM_HEALING, 125);
    NoteRenownWeaponJobCount("sandvich: one meal", merc, 42, RENOWN_WM_USES, 1);
    TF2_OnConditionRemoved(merc, TFCond_Taunting);
    NoteRenownWeaponJobCount("sandvich: a taunt is no meal", merc, 42, RENOWN_WM_USES, 1);
}

// A Scout's heal of an ally is his Mad Milk's, whatever he holds (#194). A
// Medic's is his Medi Gun's. Only the stand-in merc counts (IsRenownTestMerc).
void RunRenownWeaponJobHealers(int merc, int ally)
{
    int user = GetClientUserId(merc);
    int allyUser = GetClientUserId(ally);
    TF2_SetPlayerClass(merc, TFClass_Scout);
    TF2_RespawnPlayer(merc);
    int held = GetRenownWeaponEntityDefindex(GetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon"));
    SetRenownWeaponJobLoadout(merc, held, 222);
    NoteRenownWeaponJob("scout: is a Scout", view_as<int>(TF2_GetPlayerClass(merc)), view_as<int>(TFClass_Scout));
    NoteRenownWeaponJob("scout: holds a roster weapon", IsRenownWeaponDefindex(held) ? 1 : 0, 1);
    FireRenownWeaponJobEvent("player_healed", "healer", user, "patient", allyUser, "amount", 20);
    NoteRenownWeaponJobCount("scout: not the held weapon's healing", merc, held, RENOWN_WM_HEALING, 0);
    NoteRenownWeaponJobCount("scout: the Mad Milk's healing", merc, 222, RENOWN_WM_HEALING, 20);

    TF2_SetPlayerClass(merc, TFClass_Engineer);
    TF2_RespawnPlayer(merc);
    held = GetRenownWeaponEntityDefindex(GetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon"));
    SetRenownWeaponJobLoadout(merc, held);
    NoteRenownWeaponJob("engineer: holds a roster weapon", IsRenownWeaponDefindex(held) ? 1 : 0, 1);
    FireRenownWeaponJobEvent("player_healed", "healer", user, "patient", allyUser, "amount", 15);
    NoteRenownWeaponJobCount("engineer: a dispenser heal is no weapon's", merc, held, RENOWN_WM_HEALING, 0);

    TF2_SetPlayerClass(merc, TFClass_Medic);
    TF2_RespawnPlayer(merc);
    int medigun = GetPlayerWeaponSlot(merc, 1);
    int medigunIndex = GetRenownWeaponEntityDefindex(medigun);
    SetRenownWeaponJobLoadout(merc, medigunIndex);
    NoteRenownWeaponJob("medic: holds a roster medi gun", IsRenownWeaponDefindex(medigunIndex) ? 1 : 0, 1);
    if (medigun != -1)
    {
        SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", medigun);
    }
    FireRenownWeaponJobEvent("player_healed", "healer", user, "patient", allyUser, "amount", 30);
    NoteRenownWeaponJobCount("medic: the medi gun heals", merc, medigunIndex, RENOWN_WM_HEALING, 30);
}

// A Spy's revolver kill through TF2's own death notice: the kill is the
// revolver's, by the weapon_def_index TF2 sends.
void RunRenownWeaponJobRevolver(int merc, int robot)
{
    TF2_SetPlayerClass(merc, TFClass_Spy);
    TF2_RespawnPlayer(merc);
    int revolver = GetPlayerWeaponSlot(merc, 0);
    int index = GetRenownWeaponEntityDefindex(revolver);
    SetRenownWeaponJobLoadout(merc, index);
    char weaponClass[32];
    if (revolver != -1)
    {
        GetEntityClassname(revolver, weaponClass, sizeof(weaponClass));
    }
    NoteRenownWeaponJob("spy: holds a roster revolver", IsRenownWeaponDefindex(index) && StrEqual(weaponClass, "tf_weapon_revolver") ? 1 : 0, 1);
    if (revolver != -1 && IsPlayerAlive(robot))
    {
        // The robots' spawn room makes them invulnerable.
        TF2_RemoveCondition(robot, TFCond_Ubercharged);
        TF2_RemoveCondition(robot, TFCond_UberchargedHidden);
        TF2_RemoveCondition(robot, TFCond_UberchargedCanteen);
        SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", revolver);
        SDKHooks_TakeDamage(robot, merc, merc, 100000.0, DMG_BULLET, revolver);
    }
    NoteRenownWeaponJob("spy: the robot died", IsPlayerAlive(robot) ? 0 : 1, 1);
    NoteRenownWeaponJobCount("spy: a revolver kill", merc, index, RENOWN_WM_KILLS, 1);
}

// The Fan O'War (355) hits a Tank: TF2's own damage call, through the hook
// that every Tank gets when it is made (renowntf/renown#140).
void RunRenownWeaponJobTank(int merc)
{
    TF2_SetPlayerClass(merc, TFClass_Scout);
    TF2_RespawnPlayer(merc);
    int fan = GetPlayerWeaponSlot(merc, 2);
    int tank = CreateEntityByName("tank_boss");
    bool ready = fan != -1 && tank > MaxClients;
    NoteRenownWeaponJob("fan: a Scout with a melee, and a Tank", ready, true);
    if (ready)
    {
        SetEntProp(fan, Prop_Send, "m_iItemDefinitionIndex", 355);
        SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", fan);
        SetRenownWeaponJobLoadout(merc, 355);
        SDKHooks_TakeDamage(tank, merc, merc, 9.0, DMG_CLUB, fan, NULL_VECTOR, NULL_VECTOR, false);
        SDKHooks_TakeDamage(tank, merc, merc, 27.0, DMG_CLUB, fan, NULL_VECTOR, NULL_VECTOR, false);
        NoteRenownWeaponJobCount("fan: two hits on a Tank", merc, 355, RENOWN_WM_TANK_DAMAGE, 36);
        g_LiveWaveRunning = false;
        SDKHooks_TakeDamage(tank, merc, merc, 9.0, DMG_CLUB, fan, NULL_VECTOR, NULL_VECTOR, false);
        g_LiveWaveRunning = true;
        NoteRenownWeaponJobCount("fan: no Tank damage outside a wave", merc, 355, RENOWN_WM_TANK_DAMAGE, 36);
    }
    if (tank > MaxClients)
    {
        RemoveEntity(tank);
    }
}
