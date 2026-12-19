#if defined _RENOWN_WEAPONS_JOBS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_TESTS_INCLUDED

// Weapon mastery: unit tests of the items that help (RENOWN_TESTS builds
// only). RenownTest_WeaponMastery runs both. Included from weapons.inc.

#if defined RENOWN_TESTS
#include <testing>

// The rules, on a record without a merc.
public void RenownTest_WeaponJobs()
{
    ResetRenownWeaponRecords();
    AssertEq("a Rocket Launcher has no job", GetRenownWeaponJobs(18), 0);
    AssertEq("a hat has no job", GetRenownWeaponJobs(126), 0);
    AssertEq("no item has no job", GetRenownWeaponJobs(-1), 0);
    AssertEq("a Festive Buff Banner is a banner", GetRenownWeaponJobs(1001), RENOWN_WJ_BANNER);
    AssertEq("a Botkiller Wrench builds and repairs", GetRenownWeaponJobs(795), RENOWN_WJ_SENTRY | RENOWN_WJ_REPAIR);
    int unknown = 0;
    for (int defindex = 0; defindex < 31000; defindex++)
    {
        if (GetRenownWeaponJobs(defindex) != 0 && !IsRenownWeaponDefindex(defindex))
        {
            unknown++;
        }
    }
    AssertEq("every item with a job is in the roster table", unknown, 0);

    // TF2 itself knows every event and message the counts need.
    AssertEq("TF2 has every event", g_WeaponJobEventsHooked, sizeof(g_WeaponJobEvents));
    AssertEq("TF2 has both messages", g_WeaponJobMessagesHooked, 2);

    int record = FindOrAddRenownWeaponRecord(RENOWN_WM_TEST_STEAMID);
    int soldier[4] = { 18, 129, 133, 1101 };
    CountRenownWeaponJobKill(record, RENOWN_WJ_ROCKET_JUMP | RENOWN_WJ_STICKY_JUMP, false, false, soldier, sizeof(soldier));
    ExpectRenownWeaponCount("a kill in a rocket jump: the Gunboats", record, 133, RENOWN_WM_BOOSTED, 1);
    ExpectRenownWeaponCount("a kill in a rocket jump: not the parachute", record, 1101, RENOWN_WM_BOOSTED, 0);
    ExpectRenownWeaponCount("a kill in a rocket jump: not the launcher", record, 18, RENOWN_WM_BOOSTED, 0);
    CountRenownWeaponJobKill(record, 0, false, false, soldier, sizeof(soldier));
    ExpectRenownWeaponCount("a kill from the ground boosts nothing", record, 133, RENOWN_WM_BOOSTED, 1);

    int engineer[4] = { 9, 140, 7, 25 };
    CountRenownWeaponJobKill(record, 0, true, false, engineer, sizeof(engineer));
    ExpectRenownWeaponCount("a sentry kill: the Wrench", record, 7, RENOWN_WM_SENTRY_KILLS, 1);
    ExpectRenownWeaponCount("a sentry kill: the Construction PDA", record, 25, RENOWN_WM_SENTRY_KILLS, 1);
    ExpectRenownWeaponCount("a sentry kill: not the idle Wrangler", record, 140, RENOWN_WM_SENTRY_KILLS, 0);
    CountRenownWeaponJobKill(record, 0, true, true, engineer, sizeof(engineer));
    ExpectRenownWeaponCount("a wrangled kill: the Wrangler", record, 140, RENOWN_WM_SENTRY_KILLS, 1);
    ExpectRenownWeaponCount("a wrangled kill: the Wrench too", record, 7, RENOWN_WM_SENTRY_KILLS, 2);
    ExpectRenownWeaponCount("a sentry kill: not the Shotgun", record, 9, RENOWN_WM_SENTRY_KILLS, 0);

    AssertEq("a meal: 50 to 250 health", GetRenownWeaponMealHealing(50, 250, 0), 200);
    AssertEq("a meal: hit for 40 meanwhile", GetRenownWeaponMealHealing(50, 210, 40), 200);
    AssertEq("a meal at full health heals nothing", GetRenownWeaponMealHealing(300, 300, 0), 0);
    AssertEq("a meal never takes health", GetRenownWeaponMealHealing(300, 250, 0), 0);
    AssertEq("a meal heals 300 at most", GetRenownWeaponMealHealing(50, 900, 0), 300);
    ResetRenownWeaponRecords();
}

// One check, kept until the stand-ins are gone: an assert stops the suite at
// once and would leave them on the server (charge_tests.inc).
void NoteRenownWeaponJob(const char[] text, int merc, int defindex, int counter, int expected)
{
    int value = GetRenownWeaponCount(g_WeaponMasteryRecordOfClient[merc], defindex, counter);
    char line[96];
    FormatEx(line, sizeof(line), "%s (%d of %d)", text, value, expected);
    NoteChargeCheck(line, value == expected);
}

void FireRenownWeaponTestEvent(const char[] name, const char[] first, int firstValue, const char[] second = "", int secondValue = 0, const char[] third = "", int thirdValue = 0)
{
    Event event = CreateEvent(name, true);
    if (event == null)
    {
        return;
    }
    event.SetInt(first, firstValue);
    if (second[0] != '\0')
    {
        event.SetInt(second, secondValue);
    }
    if (third[0] != '\0')
    {
        event.SetInt(third, thirdValue);
    }
    event.Fire(true);
}

void SendRenownWeaponTestMessage(const char[] name, int attacker, int victim)
{
    int players[1];
    players[0] = attacker;
    BfWrite data = view_as<BfWrite>(StartMessage(name, players, 1, USERMSG_RELIABLE));
    if (data != null)
    {
        data.WriteByte(attacker);
        data.WriteByte(victim);
        EndMessage();
    }
}

// A robot of the mercs' destroyed, as player_death says it.
void KillForRenownWeaponTest(int merc, int robot, int defindex, int customKill, int inflictor)
{
    Event death = CreateEvent("player_death", true);
    if (death == null)
    {
        return;
    }
    death.SetInt("userid", GetClientUserId(robot));
    death.SetInt("attacker", GetClientUserId(merc));
    death.SetInt("weapon_def_index", defindex);
    death.SetInt("customkill", customKill);
    death.SetInt("inflictor_entindex", inflictor);
    OnRenownWeaponRobotDeath(death);
    death.Cancel();
}

void SetRenownWeaponTestLoadout(int merc, const int[] items, int count)
{
    g_TfLoadoutCount[merc] = count;
    for (int index = 0; index < count; index++)
    {
        g_TfLoadoutDefindex[merc][index] = items[index];
    }
}

// The whole way: TF2's events, messages, conditions and entities, on two
// mercs and a robot.
public void RenownTest_WeaponJobEvents()
{
    ResetRenownWeaponRecords();
    int merc = CreateRenownExpTestMerc("Jobs");
    int ally = CreateRenownExpTestMerc("Jobs Ally");
    int robot = CreateRenownTestRobot("Renown Test Jobs Robot", false, 1.0);
    bool ready = merc > 0 && ally > 0 && robot > 0 && IsPlayerAlive(merc) && IsRenownWeaponMasteryActive() && GetRenownWeaponRecord(merc) != -1;
    NoteChargeCheck("two mercs and a robot are in, and mastery counts", ready);
    int checks = 1;
    if (ready)
    {
        RoundState saved = GameRules_GetRoundState();
        checks += RunRenownWeaponJobEvents(merc, ally, robot);
        checks += RunRenownWeaponJobConditions(merc, robot);
        checks += RunRenownWeaponJobEntities(merc, robot);
        GameRules_SetProp("m_iRoundState", saved);
    }
    KickRenownExpTestMerc(merc);
    KickRenownExpTestMerc(ally);
    if (robot > 0)
    {
        KickClient(robot, "Renown test");
    }
    ResetRenownWeaponRecords();
    AssertChargeChecks(checks);
}

int RunRenownWeaponJobEvents(int merc, int ally, int robot)
{
    int items[10] = { 129, 133, 1179, 46, 59, 1180, 58, 57, 231, 642 };
    SetRenownWeaponTestLoadout(merc, items, sizeof(items));
    int mercId = GetClientUserId(merc);
    int allyId = GetClientUserId(ally);

    // A banner: each ally once per blow, never the owner.
    FireRenownWeaponTestEvent("deploy_buff_banner", "buff_owner", mercId);
    FireRenownWeaponTestEvent("player_buff", "userid", mercId, "buff_owner", mercId);
    FireRenownWeaponTestEvent("player_buff", "userid", allyId, "buff_owner", mercId);
    FireRenownWeaponTestEvent("player_buff", "userid", allyId, "buff_owner", mercId);
    NoteRenownWeaponJob("a banner: one ally, once", merc, 129, RENOWN_WM_ALLIES, 1);
    FireRenownWeaponTestEvent("deploy_buff_banner", "buff_owner", mercId);
    FireRenownWeaponTestEvent("player_buff", "userid", allyId, "buff_owner", mercId);
    NoteRenownWeaponJob("blown again: the ally counts again", merc, 129, RENOWN_WM_ALLIES, 2);

    // Uses count only in a wave.
    GameRules_SetProp("m_iRoundState", RoundState_BetweenRounds);
    FireRenownWeaponTestEvent("rocketpack_launch", "userid", mercId);
    NoteRenownWeaponJob("a launch before the wave", merc, 1179, RENOWN_WM_USES, 0);
    GameRules_SetProp("m_iRoundState", RoundState_RoundRunning);
    FireRenownWeaponTestEvent("rocketpack_launch", "userid", mercId);
    NoteRenownWeaponJob("a launch in the wave", merc, 1179, RENOWN_WM_USES, 1);
    FireRenownWeaponTestEvent("rocket_jump", "userid", mercId);
    FireRenownWeaponTestEvent("rocket_jump", "userid", mercId);
    NoteRenownWeaponJob("two blasts are one rocket jump", merc, 133, RENOWN_WM_USES, 1);

    FireRenownWeaponTestEvent("damage_prevented", "victim", merc, "amount", 250, "condition", 14);
    FireRenownWeaponTestEvent("damage_prevented", "victim", merc, "amount", 90, "condition", 5);
    NoteRenownWeaponJob("Bonk!: damage dodged, not what an Uber stops", merc, 46, RENOWN_WM_BLOCKED, 250);
    FireRenownWeaponTestEvent("damage_mitigated", "mitigator", mercId, "amount", 5000, "itemdefindex", 59);
    FireRenownWeaponTestEvent("damage_mitigated", "mitigator", mercId, "amount", 70, "itemdefindex", 354);
    NoteRenownWeaponJob("the Dead Ringer: 1,000 of one hit at most", merc, 59, RENOWN_WM_BLOCKED, 1000);
    FireRenownWeaponTestEvent("deadringer_cheat_death", "spy", mercId);
    NoteRenownWeaponJob("the Dead Ringer: a death cheated", merc, 59, RENOWN_WM_SAVES, 1);
    FireRenownWeaponTestEvent("gas_doused_player_ignited", "douser", merc, "victim", robot);
    FireRenownWeaponTestEvent("gas_doused_player_ignited", "douser", merc, "victim", ally);
    NoteRenownWeaponJob("gas: a robot lit, not a merc", merc, 1180, RENOWN_WM_COVERED, 1);

    SendRenownWeaponTestMessage("PlayerJarated", merc, robot);
    SendRenownWeaponTestMessage("PlayerJarated", merc, ally);
    NoteRenownWeaponJob("Jarate: a robot covered, not a merc", merc, 58, RENOWN_WM_COVERED, 1);
    SendRenownWeaponTestMessage("PlayerShieldBlocked", robot, merc);
    NoteRenownWeaponJob("the Razorback: a backstab stopped", merc, 57, RENOWN_WM_SAVES, 1);

    OnRenownWeaponJobHurt(merc, robot, RENOWN_WJ_CUSTOM_BURNING, 12);
    OnRenownWeaponJobHurt(merc, robot, 0, 40);
    NoteRenownWeaponJob("Darwin's: fire only", merc, 231, RENOWN_WM_BLOCKED, 12);
    OnRenownWeaponJobHealed(merc, merc, 4);
    NoteRenownWeaponJob("the Cozy Camper: health regained", merc, 642, RENOWN_WM_HEALING, 4);
    return 13;
}

int RunRenownWeaponJobConditions(int merc, int robot)
{
    int items[9] = { 6, 163, 46, 133, 1101, 1179, 131, 405, 30 };
    SetRenownWeaponTestLoadout(merc, items, sizeof(items));
    OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_MINICRITS);
    OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_BONKED);
    OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_PARACHUTE);
    OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_CHARGING);
    OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_CLOAKED);
    NoteRenownWeaponJob("a can of Crit-a-Cola", merc, 163, RENOWN_WM_USES, 1);
    NoteRenownWeaponJob("a can of Bonk!", merc, 46, RENOWN_WM_USES, 1);
    NoteRenownWeaponJob("the parachute opened", merc, 1101, RENOWN_WM_USES, 1);
    NoteRenownWeaponJob("a charge: the shield", merc, 131, RENOWN_WM_USES, 1);
    NoteRenownWeaponJob("a charge: the booties", merc, 405, RENOWN_WM_USES, 1);
    NoteRenownWeaponJob("a cloak", merc, 30, RENOWN_WM_USES, 1);

    // A plain kill, then one with each effect up.
    KillForRenownWeaponTest(merc, robot, 18, 0, merc);
    NoteRenownWeaponJob("a plain kill is worn", merc, 163, RENOWN_WM_WORN, 1);
    NoteRenownWeaponJob("a plain kill is not boosted", merc, 163, RENOWN_WM_BOOSTED, 0);
    TF2_AddCondition(merc, RENOWN_WJ_COND_MINICRITS, 5.0);
    KillForRenownWeaponTest(merc, robot, 18, 0, merc);
    TF2_RemoveCondition(merc, RENOWN_WJ_COND_MINICRITS);
    NoteRenownWeaponJob("a kill on Crit-a-Cola", merc, 163, RENOWN_WM_BOOSTED, 1);
    NoteRenownWeaponJob("that kill is no charge", merc, 131, RENOWN_WM_BOOSTED, 0);
    TF2_AddCondition(merc, RENOWN_WJ_COND_BLAST_JUMP, 5.0);
    KillForRenownWeaponTest(merc, robot, 18, 0, merc);
    TF2_RemoveCondition(merc, RENOWN_WJ_COND_BLAST_JUMP);
    NoteRenownWeaponJob("a kill in a rocket jump", merc, 133, RENOWN_WM_BOOSTED, 1);

    // The bash always, a swing only with the melee weapon.
    g_WeaponJobChargedAt[merc] = -RENOWN_WJ_UNCLOAK_SECONDS;
    g_WeaponJobUncloakedAt[merc] = -RENOWN_WJ_UNCLOAK_SECONDS;
    KillForRenownWeaponTest(merc, robot, 131, RENOWN_WJ_CUSTOM_CHARGE_IMPACT, merc);
    NoteRenownWeaponJob("a shield bash", merc, 131, RENOWN_WM_BOOSTED, 1);
    OnRenownWeaponConditionRemoved(merc, RENOWN_WJ_COND_CHARGING);
    int melee = GetRenownWeaponEntityDefindex(GetPlayerWeaponSlot(merc, 2));
    KillForRenownWeaponTest(merc, robot, melee, 0, merc);
    KillForRenownWeaponTest(merc, robot, 18, 0, merc);
    NoteRenownWeaponJob("a swing at the end of a charge, not a rocket", merc, 131, RENOWN_WM_BOOSTED, 2);

    int before = GetRenownWeaponCount(g_WeaponMasteryRecordOfClient[merc], 30, RENOWN_WM_BOOSTED);
    OnRenownWeaponConditionRemoved(merc, RENOWN_WJ_COND_CLOAKED);
    KillForRenownWeaponTest(merc, robot, 4, RENOWN_WM_CUSTOM_BACKSTAB, merc);
    NoteRenownWeaponJob("a kill right after uncloaking", merc, 30, RENOWN_WM_BOOSTED, before + 1);
    return 14;
}

int RunRenownWeaponJobEntities(int merc, int robot)
{
    int items[5] = { 42, 7, 140, 25, 735 };
    SetRenownWeaponTestLoadout(merc, items, sizeof(items));
    int mercId = GetClientUserId(merc);
    int held = GetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon");
    int index = GetRenownWeaponEntityDefindex(held);
    NoteChargeCheck("the merc holds a weapon", index != -1);
    if (index != -1)
    {
        // A Sandvich in hand: the meal, then a conga with it.
        SetEntProp(held, Prop_Send, "m_iItemDefinitionIndex", 42);
        SetEntProp(merc, Prop_Send, "m_iTauntIndex", 0);
        SetEntityHealth(merc, 50);
        OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_TAUNTING);
        OnRenownWeaponJobHurt(merc, robot, 0, 30);
        SetEntityHealth(merc, 150);
        OnRenownWeaponConditionRemoved(merc, RENOWN_WJ_COND_TAUNTING);
        SetEntProp(merc, Prop_Send, "m_iTauntIndex", 3);
        OnRenownWeaponConditionAdded(merc, RENOWN_WJ_COND_TAUNTING);
        OnRenownWeaponConditionRemoved(merc, RENOWN_WJ_COND_TAUNTING);
        SetEntProp(merc, Prop_Send, "m_iTauntIndex", 0);
        // A Wrench in hand repairs; the same event with a Sandvich does not.
        OnRenownWeaponJobRepaired(merc, 90);
        SetEntProp(held, Prop_Send, "m_iItemDefinitionIndex", 7);
        OnRenownWeaponJobRepaired(merc, 60);
        SetEntProp(held, Prop_Send, "m_iItemDefinitionIndex", index);
    }
    NoteRenownWeaponJob("a Sandvich eaten, a conga not", merc, 42, RENOWN_WM_USES, 1);
    NoteRenownWeaponJob("the Sandvich: 100 up and 30 lost meanwhile", merc, 42, RENOWN_WM_HEALING, 130);
    NoteRenownWeaponJob("repairs with the Wrench in hand", merc, 7, RENOWN_WM_REPAIRED, 60);

    Event built = CreateEvent("player_builtobject", true);
    if (built != null)
    {
        built.SetInt("userid", mercId);
        built.SetInt("object", 0);
        HandleRenownWeaponEvent(built, "player_builtobject");
        built.SetInt("object", RENOWN_WJ_OBJECT_SAPPER);
        HandleRenownWeaponEvent(built, "player_builtobject");
        built.Cancel();
    }
    NoteRenownWeaponJob("a building put up, a sapper not", merc, 25, RENOWN_WM_USES, 1);

    // A sentry gun's kill, then one with the Wrangler on it.
    int sentry = CreateEntityByName("obj_sentrygun");
    NoteChargeCheck("a sentry gun", sentry > MaxClients);
    if (sentry > MaxClients)
    {
        SetEntPropEnt(sentry, Prop_Send, "m_hBuilder", merc);
        KillForRenownWeaponTest(merc, robot, -1, 0, sentry);
        SetEntProp(sentry, Prop_Send, "m_bPlayerControlled", 1);
        KillForRenownWeaponTest(merc, robot, -1, 0, sentry);
        SetEntPropEnt(sentry, Prop_Send, "m_hBuilder", -1);
        RemoveEntity(sentry);
    }
    NoteRenownWeaponJob("both sentry kills: the Wrench", merc, 7, RENOWN_WM_SENTRY_KILLS, 2);
    NoteRenownWeaponJob("the wrangled one: the Wrangler", merc, 140, RENOWN_WM_SENTRY_KILLS, 1);

    // A robot sapped, with no sapper about and then with the merc's on it.
    OnRenownWeaponConditionAdded(robot, RENOWN_WJ_COND_SAPPED);
    NoteRenownWeaponJob("sapped by nobody", merc, 735, RENOWN_WM_COVERED, 0);
    int sapper = CreateEntityByName("obj_attachment_sapper");
    NoteChargeCheck("a sapper", sapper > MaxClients);
    if (sapper > MaxClients)
    {
        SetEntPropEnt(sapper, Prop_Send, "m_hBuilder", merc);
        SetEntPropEnt(sapper, Prop_Send, "m_hBuiltOnEntity", robot);
        OnRenownWeaponConditionAdded(robot, RENOWN_WJ_COND_SAPPED);
        SetEntPropEnt(sapper, Prop_Send, "m_hBuiltOnEntity", -1);
        SetEntPropEnt(sapper, Prop_Send, "m_hBuilder", -1);
        RemoveEntity(sapper);
    }
    NoteRenownWeaponJob("sapped by the merc", merc, 735, RENOWN_WM_COVERED, 1);
    return 11;
}
#endif
