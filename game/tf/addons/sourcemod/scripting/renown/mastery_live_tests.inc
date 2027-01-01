#if defined _RENOWN_MASTERY_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MASTERY_LIVE_TESTS_INCLUDED

// Weapon and class mastery in a running game (#194, RENOWN_TESTS builds
// only). sm_renown_test_mastery spawns a stand-in merc and a stand-in robot.
// For every class the merc destroys the robot with its stock weapon and with
// the copies a merc may carry instead: the Strange or Australium one, the
// Festive one, a Botkiller and a war paint. Each kill goes through TF2's own
// damage, so TF2 names the weapon in player_death as it does in a match.
// Every kill must count once for that item's index (the API folds a copy
// into its weapon, weapon-mastery.ts), and the class's "destroy robots as"
// step must count every kill made as that class and none made as another.
// Then the weapons no merc had progress with on the live server by 27 Dec 2026
// go through the same kill (s_MasteryLiveUnused). One line per weapon and
// class, as a table for the issue. Included from weapon_looks_tests.inc.

#define RENOWN_ML_MERC "Renown Test Merc Mastery"
#define RENOWN_ML_ROBOT "Renown Test Robot Mastery"
#define RENOWN_ML_ROWS 10
#define RENOWN_ML_COPIES 5
#define RENOWN_ML_TARGET 100000
#define RENOWN_ML_UNUSED 32

// TF2 class, weapon slot, then the stock item and its copies: Strange or
// Australium, Festive, Botkiller, war paint. 0 is a copy TF2 does not have.
static int s_MasteryLiveRows[RENOWN_ML_ROWS][2 + RENOWN_ML_COPIES] = {
    { 1, 0, 13, 200, 669, 799, 15002 },  // Scout: Scattergun
    { 3, 0, 18, 205, 658, 800, 15006 },  // Soldier: Rocket Launcher
    { 7, 0, 21, 208, 659, 798, 15005 },  // Pyro: Flame Thrower
    { 4, 0, 19, 206, 1007, 0, 15077 },   // Demoman: Grenade Launcher
    { 6, 0, 15, 202, 654, 793, 15004 },  // Heavy: Minigun
    { 9, 0, 9, 199, 1141, 0, 15003 },    // Engineer: Shotgun
    { 5, 0, 17, 204, 0, 0, 0 },          // Medic: Syringe Gun
    { 2, 0, 14, 201, 664, 792, 15000 },  // Sniper: Sniper Rifle
    { 8, 0, 24, 210, 1142, 0, 15011 },   // Spy: Revolver
    { 8, 2, 4, 194, 665, 794, 15080 }    // Spy: Knife
};
// TF2 class, weapon slot, item: weapons with no live progress yet.
static int s_MasteryLiveUnused[RENOWN_ML_UNUSED][3] = {
    { 1, 0, 220 }, // Shortstop
    { 1, 0, 1103 }, // Back Scatter
    { 1, 1, 773 }, // Pretty Boy's Pocket Pistol
    { 1, 2, 221 }, // Holy Mackerel
    { 1, 2, 317 }, // Candy Cane
    { 3, 0, 237 }, // Rocket Jumper
    { 3, 0, 414 }, // Liberty Launcher
    { 3, 1, 442 }, // Righteous Bison
    { 3, 2, 154 }, // Pain Train
    { 7, 1, 595 }, // Manmelter
    { 7, 2, 348 }, // Sharpened Volcano Fragment
    { 4, 0, 996 }, // Loose Cannon
    { 4, 0, 1151 }, // Iron Bomber
    { 4, 1, 1150 }, // Quickiebomb Launcher
    { 4, 2, 307 }, // Ullapool Caber
    { 4, 2, 327 }, // Claidheamh Mor
    { 4, 2, 404 }, // Persian Persuader
    { 6, 2, 426 }, // Eviction Notice
    { 9, 2, 155 }, // Southern Hospitality
    { 5, 2, 8 }, // Bonesaw
    { 5, 2, 304 }, // Amputator
    { 2, 0, 14 }, // Sniper Rifle
    { 2, 0, 230 }, // Sydney Sleeper
    { 2, 0, 402 }, // Bazaar Bargain
    { 2, 0, 526 }, // Machina
    { 2, 0, 1098 }, // Classic
    { 2, 1, 16 }, // SMG
    { 2, 2, 3 }, // Kukri
    { 2, 2, 171 }, // Tribalman's Shiv
    { 2, 2, 401 }, // Shahanshah
    { 8, 0, 24 }, // Revolver
    { 8, 2, 649 }  // Spy-cicle
};
static char s_MasteryLiveCopyNames[RENOWN_ML_COPIES][] = { "stock", "Strange/Australium", "Festive", "Botkiller", "war paint" };

// What the last robot death said killed it, for the notes.
int s_MasteryLiveDeathDefindex = -1;
char s_MasteryLiveDeathWeapon[48];

int g_RenownMasteryLiveMerc;
int g_RenownMasteryLiveRobot;
int g_RenownMasteryLiveFailed;

void InitRenownMasteryLiveTests()
{
    RegServerCmd("sm_renown_test_mastery", Command_RenownTestMastery, "Test build: destroy a stand-in robot with every class's weapons and their copies; check weapon and class mastery count each kill");
}

void NoteRenownMasteryLive(bool passed, const char[] format, any ...)
{
    char text[192];
    VFormat(text, sizeof(text), format, 3);
    PrintToServer("%s mastery live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", text);
    if (!passed)
    {
        g_RenownMasteryLiveFailed++;
    }
}

public Action Command_RenownTestMastery(int args)
{
    g_RenownMasteryLiveFailed = 0;
    FreeRenownWeaponJobSlots();
    int merc = CreateRenownWeaponJobClient(RENOWN_ML_MERC, TFTeam_Red, TFClass_Scout);
    int robot = CreateRenownWeaponJobClient(RENOWN_ML_ROBOT, TFTeam_Blue, TFClass_Heavy);
    g_RenownMasteryLiveMerc = merc > 0 ? GetClientUserId(merc) : 0;
    g_RenownMasteryLiveRobot = robot > 0 ? GetClientUserId(robot) : 0;
    CreateTimer(1.0, Timer_RenownTestMastery, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownTestMastery(Handle timer)
{
    int merc = GetClientOfUserId(g_RenownMasteryLiveMerc);
    int robot = GetClientOfUserId(g_RenownMasteryLiveRobot);
    NoteRenownMasteryLive(merc > 0 && robot > 0, "a stand-in merc and a stand-in robot joined");
    if (merc > 0 && robot > 0)
    {
        RunRenownMasteryLive(merc, robot);
    }
    KickRenownWeaponJobClient(merc);
    KickRenownWeaponJobClient(robot);
    PrintToServer("%s mastery live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownMasteryLiveFailed);
    return Plugin_Stop;
}

void RunRenownMasteryLive(int merc, int robot)
{
    // The test server runs with sv_cheats on, which pauses all counting:
    // count as with cheats off for the length of the check.
    bool savedPaused = g_RenownProgressPaused;
    int savedSwitch = g_CvarWeaponMastery.IntValue;
    bool savedWave = g_LiveWaveRunning;
    int savedCounting = g_RenownWaveCountingTest;
    bool savedLoaded = g_StateLoaded[merc];
    g_RenownProgressPaused = false;
    g_CvarWeaponMastery.SetInt(1);
    g_LiveWaveRunning = true;
    g_RenownWaveCountingTest = 1;
    g_StateLoaded[merc] = true;

    int record = GetRenownWeaponRecord(merc);
    NoteRenownMasteryLive(IsRenownWeaponMasteryActive(), "weapon mastery is on");
    NoteRenownMasteryLive(record != -1, "the merc's weapons are counted");
    bool standing = StandUpRenownMasteryLiveRobot(robot);
    NoteRenownMasteryLive(IsRenownRobotLogActive() && standing, "the robot log counts the stand-in robot (log %s, team %d)", IsRenownRobotLogActive() ? "on" : "off", GetClientTeam(robot));
    HookEvent("player_death", OnRenownMasteryLiveDeath);
    int contract = AddRenownMasteryLiveContract();
    NoteRenownMasteryLive(contract != -1, "room for a test class step");
    if (record != -1 && contract != -1)
    {
        int lastClass = 0, classKills = 0, classFirst = 0;
        for (int row = 0; row < RENOWN_ML_ROWS; row++)
        {
            int classIndex = s_MasteryLiveRows[row][0];
            if (classIndex != lastClass)
            {
                if (lastClass != 0)
                {
                    classKills += RunRenownMasteryLiveUnused(merc, robot, record, lastClass);
                    NoteRenownMasteryLiveClass(lastClass, merc, contract, classFirst, classKills);
                }
                lastClass = classIndex;
                classKills = 0;
                EmptyRenownMasteryLiveRecord(record);
                SetRenownMasteryLiveClass(merc, contract, classIndex);
                classFirst = g_ContractProgress[merc][contract];
            }
            classKills += RunRenownMasteryLiveRow(merc, robot, record, row);
        }
        classKills += RunRenownMasteryLiveUnused(merc, robot, record, lastClass);
        NoteRenownMasteryLiveClass(lastClass, merc, contract, classFirst, classKills);
        CheckRenownMasteryLiveOtherClass(merc, robot, contract);
    }
    RemoveRenownMasteryLiveContract(contract, merc);
    UnhookEvent("player_death", OnRenownMasteryLiveDeath);

    ResetRenownWeaponRecords();
    g_StateLoaded[merc] = savedLoaded;
    g_RenownWaveCountingTest = savedCounting;
    g_LiveWaveRunning = savedWave;
    g_CvarWeaponMastery.SetInt(savedSwitch);
    g_RenownProgressPaused = savedPaused;
}

// A merc's record holds RENOWN_WM_SLOTS weapons until a report to the API
// empties it. The test server sends no reports, so the record is emptied
// before each class, as a report would, and the 40 weapons tried here never
// run out of room.
void EmptyRenownMasteryLiveRecord(int record)
{
    for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
    {
        g_WeaponMasteryDefindex[record][slot] = -1;
        for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
        {
            g_WeaponMasteryCount[record][slot][counter] = 0;
            g_WeaponMasterySent[record][slot][counter] = 0;
        }
    }
}

public void OnRenownMasteryLiveDeath(Event event, const char[] name, bool dontBroadcast)
{
    s_MasteryLiveDeathDefindex = event.GetInt("weapon_def_index", -1);
    event.GetString("weapon", s_MasteryLiveDeathWeapon, sizeof(s_MasteryLiveDeathWeapon));
}

// One weapon and its copies; the kills made.
int RunRenownMasteryLiveRow(int merc, int robot, int record, int row)
{
    int kills = 0;
    for (int copy = 0; copy < RENOWN_ML_COPIES; copy++)
    {
        int defindex = s_MasteryLiveRows[row][2 + copy];
        if (defindex != 0 && KillAsRenownMasteryLiveItem(merc, robot, record, s_MasteryLiveRows[row][0], s_MasteryLiveRows[row][1], defindex, s_MasteryLiveCopyNames[copy]))
        {
            kills++;
        }
    }
    return kills;
}

// The class's weapons without live progress; the kills made.
int RunRenownMasteryLiveUnused(int merc, int robot, int record, int classIndex)
{
    int kills = 0;
    for (int row = 0; row < RENOWN_ML_UNUSED; row++)
    {
        if (s_MasteryLiveUnused[row][0] == classIndex && KillAsRenownMasteryLiveItem(merc, robot, record, classIndex, s_MasteryLiveUnused[row][1], s_MasteryLiveUnused[row][2], "unused live"))
        {
            kills++;
        }
    }
    return kills;
}

// One kill with the class's weapon of that slot named as this item. Whether
// the robot was destroyed; the note says if it counted once for the item.
bool KillAsRenownMasteryLiveItem(int merc, int robot, int record, int classIndex, int slot, int defindex, const char[] label)
{
    int weapon = GetPlayerWeaponSlot(merc, slot);
    if (weapon <= MaxClients)
    {
        NoteRenownMasteryLive(false, "%s holds a weapon in slot %d", g_RenownClassIds[classIndex], slot);
        return false;
    }
    int own = GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex");
    SetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex", defindex);
    int before = GetRenownWeaponCount(record, defindex, RENOWN_WM_KILLS);
    s_MasteryLiveDeathDefindex = -1;
    s_MasteryLiveDeathWeapon[0] = '\0';
    bool died = KillRenownMasteryLiveRobot(merc, robot, weapon);
    int counted = GetRenownWeaponCount(record, defindex, RENOWN_WM_KILLS) - before;
    if (IsValidEntity(weapon))
    {
        SetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex", own);
    }
    NoteRenownMasteryLive(died && counted == 1 && IsRenownWeaponDefindex(defindex), "%s slot %d %s item %d: robot destroyed %s, weapon kills +%d (the kill said item %d, %s)", g_RenownClassIds[classIndex], slot, label, defindex, died ? "yes" : "no", counted, s_MasteryLiveDeathDefindex, s_MasteryLiveDeathWeapon);
    return died;
}

// Mann vs. Machine moves a stand-in off BLU, at once or a moment later, and
// a robot on RED is neither hurt by the merc nor counted. Whether it now
// stands on the robots' team, alive.
bool StandUpRenownMasteryLiveRobot(int robot)
{
    PutRenownTestClientOnTeam(robot, view_as<int>(TFTeam_Blue));
    if (!IsPlayerAlive(robot))
    {
        TF2_SetPlayerClass(robot, TFClass_Heavy);
        TF2_RespawnPlayer(robot);
        PutRenownTestClientOnTeam(robot, view_as<int>(TFTeam_Blue));
    }
    return IsPlayerAlive(robot) && IsRenownRobotClient(robot);
}

// The robot alive and hittable, then a killing blow with the weapon.
bool KillRenownMasteryLiveRobot(int merc, int robot, int weapon)
{
    if (!StandUpRenownMasteryLiveRobot(robot))
    {
        return false;
    }
    // A robot in its spawn room is shielded, as in a match.
    TF2_RemoveCondition(robot, TFCond_UberchargedHidden);
    TF2_RemoveCondition(robot, TFCond_Ubercharged);
    TF2_RemoveCondition(robot, TFCond_UberchargedCanteen);
    SetEntProp(robot, Prop_Data, "m_takedamage", 2);
    // In hand, as a player fires it: the kill names the weapon the merc holds.
    SetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon", weapon);
    SDKHooks_TakeDamage(robot, merc, merc, 100000.0, DMG_BULLET, weapon);
    return !IsPlayerAlive(robot);
}

// The merc as this class, with its stock weapons.
void SetRenownMasteryLiveClass(int merc, int contract, int classIndex)
{
    TF2_SetPlayerClass(merc, view_as<TFClassType>(classIndex));
    TF2_RespawnPlayer(merc);
    strcopy(g_ContractFilterValues[contract][0], sizeof(g_ContractFilterValues[][]), g_RenownClassIds[classIndex]);
    BuildContractIndex();
}

void NoteRenownMasteryLiveClass(int classIndex, int merc, int contract, int first, int kills)
{
    int counted = g_ContractProgress[merc][contract] - first;
    NoteRenownMasteryLive(kills > 0 && counted == kills, "%s class step \"destroy robots as %s\": %d of %d kills counted", g_RenownClassIds[classIndex], g_RenownClassIds[classIndex], counted, kills);
}

// A kill made as another class does not count for this class's step.
void CheckRenownMasteryLiveOtherClass(int merc, int robot, int contract)
{
    strcopy(g_ContractFilterValues[contract][0], sizeof(g_ContractFilterValues[][]), "scout");
    BuildContractIndex();
    int before = g_ContractProgress[merc][contract];
    int weapon = GetPlayerWeaponSlot(merc, 2);
    bool died = weapon > MaxClients && KillRenownMasteryLiveRobot(merc, robot, weapon);
    NoteRenownMasteryLive(died && g_ContractProgress[merc][contract] == before, "a kill as Spy adds nothing to the Scout step");
}

// A step like class-mastery.ts's destroy(): renown_robot_destroyed with a
// player_class filter, past the loaded contracts. -1 when there is no room.
int AddRenownMasteryLiveContract()
{
    int contract = g_ContractCount;
    if (contract >= RENOWN_MAX_CONTRACTS)
    {
        return -1;
    }
    strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), "renown-test-mastery-live");
    strcopy(g_ContractDisplayNames[contract], sizeof(g_ContractDisplayNames[]), "Mastery check");
    strcopy(g_ContractEvent[contract], sizeof(g_ContractEvent[]), "renown_robot_destroyed");
    g_ContractCadence[contract][0] = '\0';
    g_ContractMode[contract][0] = '\0';
    g_ContractMap[contract][0] = '\0';
    g_ContractMission[contract][0] = '\0';
    g_ContractAmountField[contract][0] = '\0';
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        g_ContractFilterFields[contract][filter][0] = '\0';
        g_ContractFilterValues[contract][filter][0] = '\0';
    }
    strcopy(g_ContractFilterFields[contract][0], sizeof(g_ContractFilterFields[][]), "player_class");
    g_ContractTarget[contract] = RENOWN_ML_TARGET;
    g_ContractPoints[contract] = 1;
    g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
    for (int client = 1; client <= MaxClients; client++)
    {
        g_ContractPeriod[client][contract] = 0;
        g_ContractProgress[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
    }
    g_ContractCount = contract + 1;
    BuildContractIndex();
    return contract;
}

void RemoveRenownMasteryLiveContract(int contract, int merc)
{
    if (contract == -1)
    {
        return;
    }
    g_ContractIds[contract][0] = '\0';
    g_ContractEvent[contract][0] = '\0';
    g_ContractProgress[merc][contract] = 0;
    g_ContractCount = contract;
    BuildContractIndex();
}
