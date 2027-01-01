#if defined _RENOWN_TESTS_ROBOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_ROBOTS_INCLUDED

// Unit tests: robot names and ids, and event players.
// Included from tests.inc.

// ---------------------------------------------------------------- robots

void ExpectStrippedName(const char[] name, const char[] expected)
{
    char value[64];
    strcopy(value, sizeof(value), name);
    StripRenownNameNumber(value);
    AssertStrEq(name, value, expected);
}

void ExpectRobotId(const char[] name, int maxlen, const char[] expected)
{
    char id[64];
    BuildRenownRobotId(name, id, maxlen);
    AssertStrEq(name, id, expected);
}

void ExpectCleanIcon(const char[] icon, const char[] expected)
{
    char value[64];
    strcopy(value, sizeof(value), icon);
    CleanRenownRobotIcon(value);
    AssertStrEq(icon, value, expected);
}

public void RenownTest_RobotNames()
{
    ExpectStrippedName("(1)Soldier", "Soldier");
    ExpectStrippedName("(12)Giant Heavy", "Giant Heavy");
    ExpectStrippedName("(1)", "(1)");
    ExpectStrippedName("()Spy", "()Spy");
    ExpectStrippedName("(x)Spy", "(x)Spy");
    ExpectStrippedName("Soldier", "Soldier");

    ExpectRobotId("Giant Heavy", 48, "giant-heavy");
    ExpectRobotId("  Sir Nukesalot!! ", 48, "sir-nukesalot");
    ExpectRobotId("Major-League", 48, "major-league");
    ExpectRobotId("a__b", 48, "a-b");
    ExpectRobotId("", 48, "");
    ExpectRobotId("!!!", 48, "");
    // Cut at the buffer, and never on a dash.
    ExpectRobotId("abcdefghij", 8, "abcdefg");
    ExpectRobotId("abc def", 6, "abc-d");
    ExpectRobotId("abcd ef", 6, "abcd");
    AssertTrue("a robot named after TF2's Heavy class has no name of its own", IsRenownUnnamedRobotId("heavyweapons"));
    AssertTrue("nor has a TFBot", IsRenownUnnamedRobotId("tfbot"));
    AssertFalse("a Deflector Heavy has", IsRenownUnnamedRobotId("deflector-heavy"));

    char name[32];
    strcopy(name, sizeof(name), "BadXName");
    name[3] = 1;
    CleanRenownRobotName(name);
    AssertStrEq("a control byte", name, "Bad?Name");

    strcopy(name, sizeof(name), "BadXName");
    name[3] = 0xC3;
    CleanRenownRobotName(name);
    AssertStrEq("a cut UTF-8 character", name, "Bad?Name");

    strcopy(name, sizeof(name), "XYber");
    name[0] = 0xC3;
    name[1] = 0x9C;
    CleanRenownRobotName(name);
    AssertEq("a whole UTF-8 character stays (first byte)", name[0] & 0xFF, 0xC3);
    AssertEq("a whole UTF-8 character stays (second byte)", name[1] & 0xFF, 0x9C);

    strcopy(name, sizeof(name), "XYZ");
    name[0] = 0xE0;
    name[1] = 0x80;
    name[2] = 0x80;
    CleanRenownRobotName(name);
    AssertStrEq("an overlong UTF-8 form", name, "???");

    strcopy(name, sizeof(name), "  Spy  ");
    CleanRenownRobotName(name);
    AssertStrEq("spaces at the ends", name, "Spy");

    ExpectCleanIcon("Heavy_Deflector", "heavy_deflector");
    ExpectCleanIcon("heavy.dds", "heavy_dds");
    ExpectCleanIcon("a b/c", "a_b_c");
}

// Each fixture is a robot name from TF2's population files (or an edge
// case) with the id game-data's robotIdFromName gives it. The plugin builds
// the id the way IdentifyRenownRobot does.
public void RenownTest_RobotIdParity()
{
    CheckRenownRobotIdFixtures("robot_ids");
}

// The same names against robotGameId, the id bounty contracts filter on.
public void RenownTest_BountyIdParity()
{
    CheckRenownRobotIdFixtures("bounty_ids");
}

void CheckRenownRobotIdFixtures(const char[] section)
{
    RequireRenownTestFixture(section);
    AssertTrue("the section has entries", g_RenownTestFixtures.GotoFirstSubKey());
    int count = 0;
    do
    {
        char raw[RENOWN_ROBOT_NAME_LENGTH];
        char robotClass[16];
        char expected[RENOWN_ROBOT_ID_LENGTH];
        g_RenownTestFixtures.GetString("name", raw, sizeof(raw));
        g_RenownTestFixtures.GetString("class", robotClass, sizeof(robotClass));
        g_RenownTestFixtures.GetString("id", expected, sizeof(expected));

        // TF2 keeps 31 bytes of a player's name.
        char name[32];
        strcopy(name, sizeof(name), raw);
        CleanRenownRobotName(name);
        char id[RENOWN_ROBOT_ID_LENGTH];
        BuildRenownRobotId(name, id, sizeof(id));
        if (IsRenownUnnamedRobotId(id))
        {
            strcopy(id, sizeof(id), robotClass);
        }
        char text[128];
        FormatEx(text, sizeof(text), "id of \"%s\"", raw);
        AssertStrEq(text, id, expected);
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey());
    AssertTrue("at least 50 robot names checked", count >= 50);
    g_RenownTestFixtures.GoBack();
}

// Robots met: once per kind however often the merc hits it, kills apart, and
// in batches. Slot MAXPLAYERS stands in for the merc: no client has it. What
// the test finds is noted first and asserted once everything is put back.
public void RenownTest_RobotsMet()
{
    int merc = MAXPLAYERS;
    int savedCount = g_RobotCount;
    int kinds = RENOWN_ROBOT_BATCH + 1;
    AssertTrue("the robot list has room for the test's robots", savedCount + kinds <= RENOWN_MAX_ROBOTS);
    bool savedPaused = g_RenownProgressPaused;
    g_RenownProgressPaused = false;
    ResetRenownRobotClient(merc);

    MeetRenownRobotByDamage(merc, -1);
    bool nothing = !StageRenownRobotBatch(merc);

    int first = -1;
    for (int kind = 0; kind < kinds; kind++)
    {
        char id[RENOWN_ROBOT_ID_LENGTH];
        FormatEx(id, sizeof(id), "renown-test-robot-%d", kind);
        int robot = FindOrAddRenownRobot(id, id, "", 1, false, false);
        if (first == -1)
        {
            first = robot;
        }
        MeetRenownRobotByDamage(merc, robot);
        MeetRenownRobotByDamage(merc, robot);
    }
    int seen = g_RobotSeen[merc][first];
    int destroyed = g_RobotDestroyed[merc][first];

    bool staged = StageRenownRobotBatch(merc);
    int sent = 0;
    for (int robot = 0; robot < g_RobotCount; robot++)
    {
        sent += g_RobotSentSeen[merc][robot];
    }
    ClearRenownRobotBatch(merc);
    bool rest = StageRenownRobotBatch(merc);
    ClearRenownRobotBatch(merc);
    MeetRenownRobotByDamage(merc, first);
    bool again = StageRenownRobotBatch(merc);

    ResetRenownRobotClient(merc);
    g_RobotCount = savedCount;
    g_RenownProgressPaused = savedPaused;

    AssertTrue("a robot not read yet is not met", nothing);
    AssertEq("two hits meet a kind once", seen, 1);
    AssertEq("a robot met is not a robot destroyed", destroyed, 0);
    AssertTrue("the robots met wait for a report", staged);
    AssertEq("one report carries a batch of kinds", sent, RENOWN_ROBOT_BATCH);
    AssertTrue("the rest goes in the next report", rest);
    AssertTrue("a kind already reported is not sent again", !again);
}

// A map change resets the merc but keeps their user ID. The API counts each
// batch name once, so the next map's reports need numbers of their own.
public void RenownTest_RobotsMetNextMap()
{
    int merc = MAXPLAYERS;
    int savedCount = g_RobotCount;
    AssertTrue("the robot list has room for the test's robot", savedCount < RENOWN_MAX_ROBOTS);
    bool savedPaused = g_RenownProgressPaused;
    g_RenownProgressPaused = false;
    ResetRenownRobotClient(merc);

    int robot = FindOrAddRenownRobot("renown-test-robot-map", "renown-test-robot-map", "", 1, false, false);
    MeetRenownRobotByDamage(merc, robot);
    bool staged = StageRenownRobotBatch(merc);
    int first = g_RobotBatchSerial[merc];

    ResetRenownRobotClient(merc);
    int waiting = g_RobotBatchSerial[merc];
    MeetRenownRobotByDamage(merc, robot);
    bool stagedNext = StageRenownRobotBatch(merc);
    int next = g_RobotBatchSerial[merc];

    ResetRenownRobotClient(merc);
    g_RobotCount = savedCount;
    g_RenownProgressPaused = savedPaused;

    AssertTrue("the first map's robots wait for a report", staged);
    AssertEq("no report waits after the map change", waiting, 0);
    AssertTrue("the next map's robots wait for a report", stagedNext);
    AssertTrue("the next map's report has a number of its own", next > first);
}

// Two Tanks at once: one going down pays who hit that one, and hits on the
// other stay for its own end. Stand-in entities take the Tanks' places.
public void RenownTest_RobotsTwoTanks()
{
    int onlySecond = MAXPLAYERS, both = MAXPLAYERS - 1;
    int first = CreateEntityByName("info_target");
    int second = CreateEntityByName("info_target");
    bool made = first != -1 && second != -1;
    bool hitFirst[MAXPLAYERS + 1], hitSecond[MAXPLAYERS + 1], hitNext[MAXPLAYERS + 1];
    int placeFirst = -1, placeSecond = -1, placeAgain = -1;
    if (made)
    {
        ResetRenownTankHits();
        placeFirst = FindOrAddRenownTankPlace(EntIndexToEntRef(first));
        placeSecond = FindOrAddRenownTankPlace(EntIndexToEntRef(second));
        placeAgain = FindOrAddRenownTankPlace(EntIndexToEntRef(first));
        g_RobotTankHits[onlySecond] = 1 << placeSecond;
        g_RobotTankHits[both] = (1 << placeFirst) | (1 << placeSecond);

        g_RobotTankLast = placeFirst;
        TakeRenownTankHits(hitFirst);
        g_RobotTankLast = placeSecond;
        TakeRenownTankHits(hitSecond);
        // The next Tank takes a free place with no old hits on it.
        g_RobotTankLast = FindOrAddRenownTankPlace(EntIndexToEntRef(first));
        TakeRenownTankHits(hitNext);
        ResetRenownTankHits();
    }
    if (first != -1)
    {
        RemoveEntity(first);
    }
    if (second != -1)
    {
        RemoveEntity(second);
    }

    AssertTrue("two stand-in Tanks can be made", made);
    AssertTrue("each Tank has a place of its own", placeFirst != placeSecond);
    AssertEq("a Tank keeps its place", placeAgain, placeFirst);
    AssertFalse("a hit on the second Tank is not one on the first", hitFirst[onlySecond]);
    AssertTrue("a merc who hit both counts for the first", hitFirst[both]);
    AssertTrue("and, with no new hit, for the second", hitSecond[both]);
    AssertTrue("a merc who hit the second counts for it", hitSecond[onlySecond]);
    AssertFalse("nobody counts for a new Tank yet", hitNext[both] || hitNext[onlySecond]);
}

// The merc destroys the stand-in robot, as the game's event says it.
void SendRenownOutOfWaveKill(int merc, int robot, bool uncounted)
{
    Event death = CreateEvent("player_death", true);
    if (death == null)
    {
        return;
    }
    // Mann vs. Machine moves a stand-in off the robots' team.
    PutRenownTestClientOnTeam(robot, RenownRobotTeam());
    death.SetInt("userid", GetClientUserId(robot));
    death.SetInt("attacker", GetClientUserId(merc));
    g_RenownEventUncounted = uncounted;
    OnRenownRobotDeath(death);
    g_RenownEventUncounted = false;
    death.Cancel();
}

// The Tank the merc hit goes down, with or without a wave running.
void SendRenownOutOfWaveTank(int merc, int wave)
{
    Event tank = CreateEvent("mvm_tank_destroyed_by_players", true);
    if (tank == null)
    {
        return;
    }
    ResetRenownTankHits();
    g_RobotTankHits[merc] = 1;
    g_RenownWaveCountingTest = wave;
    Event_RenownGameEvent(tank, "mvm_tank_destroyed_by_players", false);
    tank.Cancel();
}

// A robot or a Tank destroyed out of a wave, such as in the seconds after a
// won mission, counts for no contract; one in a wave does.
public void RenownTest_RobotsOutOfWave()
{
    if (!IsRenownMvmRuntime())
    {
        PrintToServer("%s robots out of a wave: no MvM map here, not checked", RENOWN_TEST_TAG);
        return;
    }
    int savedCount = g_RobotCount;
    bool savedPaused = g_RenownProgressPaused;
    int savedLog = g_CvarRobotLog.IntValue;
    bool savedHeads = GetConVarBool(g_CvarHeads);
    int savedWave = g_RenownWaveCountingTest;
    int savedCounted = g_RenownPlayCounted;
    int savedLeftOut = g_RenownPlayLeftOut;
    FreeRenownWeaponJobSlots();
    int merc = CreateRenownWeaponJobClient("Renown Test Merc Out", TFTeam_Red, TFClass_Soldier);
    int robot = CreateRenownWeaponJobClient("Renown Test Robot Out", TFTeam_Blue, TFClass_Heavy);
    int contract = AddRenownMasteryLiveContract();
    bool ready = merc > 0 && robot > 0 && contract != -1;
    int tankOut = -1, tankIn = -1, robotOut = -1, robotIn = -1;
    if (ready)
    {
        strcopy(g_ContractFilterValues[contract][0], sizeof(g_ContractFilterValues[][]), "soldier");
        BuildContractIndex();
        g_RenownProgressPaused = false;
        g_CvarRobotLog.SetInt(1);
        SetConVarBool(g_CvarHeads, false);
        bool savedLoaded = g_StateLoaded[merc];
        g_StateLoaded[merc] = true;

        SendRenownOutOfWaveTank(merc, 0);
        tankOut = g_ContractProgress[merc][contract];
        SendRenownOutOfWaveTank(merc, 1);
        tankIn = g_ContractProgress[merc][contract];
        SendRenownOutOfWaveKill(merc, robot, true);
        robotOut = g_ContractProgress[merc][contract];
        SendRenownOutOfWaveKill(merc, robot, false);
        robotIn = g_ContractProgress[merc][contract];

        for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
        {
            g_Stats[merc][stat] = 0;
        }
        ResetRenownRobotClient(merc);
        g_StateLoaded[merc] = savedLoaded;
    }
    RemoveRenownMasteryLiveContract(contract, merc);
    KickRenownWeaponJobClient(merc);
    KickRenownWeaponJobClient(robot);
    // The suites after this one need the two places.
    FreeRenownWeaponJobSlots();
    g_RenownPlayLeftOut = savedLeftOut;
    g_RenownPlayCounted = savedCounted;
    g_RenownWaveCountingTest = savedWave;
    SetConVarBool(g_CvarHeads, savedHeads);
    g_CvarRobotLog.SetInt(savedLog);
    g_RenownProgressPaused = savedPaused;
    g_RobotCount = savedCount;

    AssertTrue("a merc, a robot and a contract stand", ready);
    AssertEq("a Tank destroyed out of a wave counts for no contract", tankOut, 0);
    AssertEq("a Tank destroyed in a wave counts", tankIn, 1);
    AssertEq("a robot destroyed out of a wave counts for no contract", robotOut, 1);
    AssertEq("a robot destroyed in a wave counts", robotIn, 2);
}

// ---------------------------------------------------------------- event players

// TF2 events name a player by entity index in some fields and by userid in
// others. A userid of one player is often the index of another, above all on
// a server that just started.
public void RenownTest_EventPlayers()
{
    AssertTrue("\"player\" is an entity index", IsEventFieldEntityIndex("player"));
    AssertTrue("\"userid\" is a userid", !IsEventFieldEntityIndex("userid"));
    AssertTrue("\"attacker\" is a userid", !IsEventFieldEntityIndex("attacker"));
    AssertTrue("\"assister\" is a userid", !IsEventFieldEntityIndex("assister"));

    int first = CreateFakeClient("Renown Test Event A");
    int second = CreateFakeClient("Renown Test Event B");
    // Two players where the userid of one is the index of the other.
    int byIndex;
    int byUserId;
    for (int a = 1; a <= MaxClients && byIndex == 0; a++)
    {
        if (!IsClientInGame(a))
        {
            continue;
        }
        for (int b = 1; b <= MaxClients; b++)
        {
            if (b != a && IsClientInGame(b) && GetClientUserId(b) == a)
            {
                byIndex = a;
                byUserId = b;
                break;
            }
        }
    }
    int picker = -2;
    int attacker = -2;
    Event pickup = CreateEvent("mvm_pickup_currency", true);
    Event death = CreateEvent("player_death", true);
    bool events = pickup != null && death != null;
    if (events && byIndex != 0)
    {
        pickup.SetInt("player", byIndex);
        picker = ResolveEventClient(pickup, "player");
        death.SetInt("attacker", byIndex);
        attacker = ResolveEventClient(death, "attacker");
    }
    if (pickup != null)
    {
        pickup.Cancel();
    }
    if (death != null)
    {
        death.Cancel();
    }
    if (first > 0)
    {
        KickClient(first, "Renown test");
    }
    if (second > 0)
    {
        KickClient(second, "Renown test");
    }

    AssertTrue("two test bots joined", first > 0 && second > 0);
    AssertTrue("the game has the two events", events);
    if (byIndex == 0)
    {
        // A server that has run for a while: every userid is past MaxClients.
        PrintToServer("%s event players: no userid equals another player's index here; the lookup itself was not checked", RENOWN_TEST_TAG);
        return;
    }
    AssertEq("mvm_pickup_currency \"player\" is the player with that index", picker, byIndex);
    AssertEq("player_death \"attacker\" is the player with that userid", attacker, byUserId);
}
