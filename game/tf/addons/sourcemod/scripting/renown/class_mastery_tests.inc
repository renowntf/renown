#if defined _RENOWN_CLASS_MASTERY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_MASTERY_TESTS_INCLUDED

// Self-tests for class_mastery.inc: ranks count in order, one stat check
// finishes at most one rank of a class, ranks held from before are skipped,
// and a carried building put down again is not a new building. Three made-up
// Engineer ranks sit past the loaded list; the real Engineer ranks are
// renamed while it runs. Everything it touches is put back.
// Each stat check goes to the server console as "[RENOWN MASTERY] ...", with
// the chat lines of the rank it finished as "[RENOWN CHAT] ...".

#include "renown/class_mastery_charge_tests.inc"

#define RENOWN_MASTERY_TEST_RANKS 3

static int s_MasteryTestTargets[RENOWN_MASTERY_TEST_RANKS] = { 30, 20, 10 };

static void ResetRenownMasteryTestMerc(int client, int first)
{
    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        g_ContractPeriod[client][contract] = 0;
        g_ContractProgress[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
    }
    ResetRenownMasteryState(client);
}

// The chat lines a merc reads when the API pays a rank, echoed to the server
// console: the rank's name, title and XP as the API sends them.
static void SayRenownMasteryTestRank(int client, int level, bool worn)
{
    static int pay[] = { 0, 250, 500, 750, 1000, 2000 };
    static char titles[][] = { "", "Recruit", "Regular", "Veteran", "Specialist", "Master" };
    char name[64], title[64];
    FormatEx(name, sizeof(name), "Engineer mastery %s", g_RenownMasteryNumerals[level]);
    FormatEx(title, sizeof(title), "Engineer %s", titles[level]);
    g_RenownChatEchoSlot = client;
    SayRenownMasteryRank(client, name, title, level, false, pay[level], worn);
    g_RenownChatEchoSlot = 0;
}

// One game event worth "amount" to every Engineer rank, the way
// ApplyContractProgress counts it, on stat check "check".
static void RunRenownMasteryTestEvent(int client, int first, int check, int amount)
{
    g_RenownMasteryCheckBias = check - GetGameTickCount();
    PrintToServer("[RENOWN MASTERY] stat check %d: one event worth %d to every Engineer rank", check, amount);
    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        bool done = g_ContractCompleted[client][contract];
        if (RenownMasteryRankCounts(client, contract))
        {
            int points = amount;
            CountContractPoints(client, contract, points);
        }
        bool fired = !done && g_ContractCompleted[client][contract];
        PrintToServer("[RENOWN MASTERY]   Rank %s: %d of %d%s", g_RenownMasteryNumerals[index + 1], g_ContractProgress[client][contract], g_ContractTarget[contract], fired ? ", done on this check" : "");
        if (fired)
        {
            SayRenownMasteryTestRank(client, index + 1, false);
        }
    }
}

public void RenownTest_ClassMasteryOrder()
{
    int client = 1;
    int first = g_ContractCount;
    if (first + RENOWN_MASTERY_TEST_RANKS > RENOWN_MAX_CONTRACTS)
    {
        AssertTrue("room for the test ranks", false);
        return;
    }

    // Hide the real Engineer ranks, so the test ranks are the ones found.
    int hidden[8];
    int hiddenCount = 0;
    for (int contract = 0; contract < first && hiddenCount < sizeof(hidden); contract++)
    {
        if (StrContains(g_ContractIds[contract], "class-mastery-engineer-") == 0)
        {
            hidden[hiddenCount++] = contract;
            g_ContractIds[contract][0] = '#';
        }
    }

    char savedIds[RENOWN_MASTERY_TEST_RANKS][RENOWN_CONTRACT_ID_LENGTH];
    char savedCadences[RENOWN_MASTERY_TEST_RANKS][16];
    int savedTargets[RENOWN_MASTERY_TEST_RANKS], savedParents[RENOWN_MASTERY_TEST_RANKS];
    int savedPeriods[RENOWN_MASTERY_TEST_RANKS], savedProgress[RENOWN_MASTERY_TEST_RANKS], savedBases[RENOWN_MASTERY_TEST_RANKS];
    bool savedCompleted[RENOWN_MASTERY_TEST_RANKS];
    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        strcopy(savedIds[index], sizeof(savedIds[]), g_ContractIds[contract]);
        strcopy(savedCadences[index], sizeof(savedCadences[]), g_ContractCadence[contract]);
        savedTargets[index] = g_ContractTarget[contract];
        savedParents[index] = g_ContractParent[contract];
        savedPeriods[index] = g_ContractPeriod[client][contract];
        savedProgress[index] = g_ContractProgress[client][contract];
        savedCompleted[index] = g_ContractCompleted[client][contract];
        savedBases[index] = g_ContractShareBase[client][contract];
        FormatEx(g_ContractIds[contract], sizeof(g_ContractIds[]), "class-mastery-engineer-%d", index + 1);
        g_ContractCadence[contract][0] = '\0';
        g_ContractTarget[contract] = s_MasteryTestTargets[index];
        g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
    }
    int savedHeld[RENOWN_MASTERY_TRACKS], savedDone[RENOWN_MASTERY_TRACKS];
    for (int classIndex = 0; classIndex < RENOWN_MASTERY_TRACKS; classIndex++)
    {
        savedHeld[classIndex] = g_RenownMasteryHeld[client][classIndex];
        savedDone[classIndex] = g_RenownMasteryDoneCheck[client][classIndex];
    }
    int savedBias = g_RenownMasteryCheckBias;
    g_ContractCount = first + RENOWN_MASTERY_TEST_RANKS;
    int rank1 = first, rank2 = first + 1, rank3 = first + 2;

    // Ids read back as class and rank.
    int classIndex, rank;
    AssertTrue("a mastery id parses", GetRenownMasteryRank(rank3, classIndex, rank));
    AssertEq("its class is Engineer", classIndex, 9);
    AssertEq("its rank is III", rank, 3);

    // Check 1: one event worth a whole rank to every rank. Rank I is done;
    // Rank II does not count on the same check, though Rank I is now done.
    PrintToServer("[RENOWN MASTERY] A merc with no Engineer rank, goals 30, 20 and 10:");
    ResetRenownMasteryTestMerc(client, first);
    RunRenownMasteryTestEvent(client, first, 1000, 30);
    AssertTrue("tier 1 fires", g_ContractCompleted[client][rank1]);
    AssertFalse("tier 2 does not fire on the same check", g_ContractCompleted[client][rank2]);
    AssertEq("tier 2 counts nothing on the same check", g_ContractProgress[client][rank2], 0);
    AssertEq("tier 3 counts nothing", g_ContractProgress[client][rank3], 0);
    // A second event on the same check still counts nothing for Rank II.
    RunRenownMasteryTestEvent(client, first, 1000, 30);
    AssertEq("still nothing for tier 2 on that check", g_ContractProgress[client][rank2], 0);

    // Check 2: Rank II counts now, and fires on its own.
    RunRenownMasteryTestEvent(client, first, 1001, 20);
    AssertTrue("tier 2 fires on the next check", g_ContractCompleted[client][rank2]);
    AssertEq("tier 3 waits for the check after", g_ContractProgress[client][rank3], 0);

    // Check 3: Rank III counts.
    RunRenownMasteryTestEvent(client, first, 1002, 4);
    AssertEq("tier 3 counts after tier 2", g_ContractProgress[client][rank3], 4);
    AssertFalse("tier 3 not done below its goal", g_ContractCompleted[client][rank3]);

    // Rank I open: only Rank I counts, never a rank above it.
    PrintToServer("[RENOWN MASTERY] A new merc, one small event:");
    ResetRenownMasteryTestMerc(client, first);
    RunRenownMasteryTestEvent(client, first, 2000, 10);
    AssertEq("tier 1 counts", g_ContractProgress[client][rank1], 10);
    AssertEq("tier 2 locked", g_ContractProgress[client][rank2], 0);
    AssertEq("tier 3 locked", g_ContractProgress[client][rank3], 0);
    AssertEq("Rank I is the open rank", GetRenownMasteryOpenRank(client, 9), 1);

    // Ranks I and II held from before: Rank III counts, the held ones do not.
    PrintToServer("[RENOWN MASTERY] A merc who holds Ranks I and II:");
    ResetRenownMasteryTestMerc(client, first);
    AssertTrue("a held key reads", SetRenownMasteryHeldKey(client, "engineer:1"));
    SetRenownMasteryHeldKey(client, "engineer:2");
    // The panel's "2 of 3 ranks": held ranks count with no progress here.
    int listed[8], ranksDone;
    AssertEq("the panel lists three ranks", GetRenownMasteryContracts(client, 9, listed, sizeof(listed), ranksDone), 3);
    AssertEq("ranks held from before count as done", ranksDone, 2);
    RunRenownMasteryTestEvent(client, first, 3000, 10);
    AssertEq("held tier 1 counts nothing", g_ContractProgress[client][rank1], 0);
    AssertEq("held tier 2 counts nothing", g_ContractProgress[client][rank2], 0);
    AssertTrue("tier 3 fires once the ones below are held", g_ContractCompleted[client][rank3]);

    // Rank III held alone (struck early): Rank I still comes first.
    PrintToServer("[RENOWN MASTERY] A merc who got Rank III early, before the rule:");
    ResetRenownMasteryTestMerc(client, first);
    SetRenownMasteryHeldKey(client, "engineer:3");
    RunRenownMasteryTestEvent(client, first, 4000, 30);
    AssertTrue("tier 1 fires before a rank held early", g_ContractCompleted[client][rank1]);
    AssertEq("tier 3 held early counts nothing", g_ContractProgress[client][rank3], 0);
    RunRenownMasteryTestEvent(client, first, 4001, 20);
    AssertTrue("tier 2 fires next", g_ContractCompleted[client][rank2]);
    AssertEq("all three behind the merc", GetRenownMasteryOpenRank(client, 9), 4);

    // Targets raised after Rank I was done (#216): Rank I stays done, and
    // Rank II counts on towards its new target.
    PrintToServer("[RENOWN MASTERY] A merc with Rank I done when the targets go up:");
    ResetRenownMasteryTestMerc(client, first);
    RunRenownMasteryTestEvent(client, first, 5000, 30);
    RunRenownMasteryTestEvent(client, first, 5001, 5);
    g_ContractTarget[rank1] = 300;
    g_ContractTarget[rank2] = 200;
    RunRenownMasteryTestEvent(client, first, 5002, 20);
    AssertTrue("tier 1 stays done at a higher target", g_ContractCompleted[client][rank1]);
    AssertEq("tier 1 keeps its progress", g_ContractProgress[client][rank1], 30);
    AssertEq("tier 2 keeps its progress and counts on", g_ContractProgress[client][rank2], 25);
    AssertFalse("tier 2 waits for the higher target", g_ContractCompleted[client][rank2]);
    g_ContractTarget[rank1] = s_MasteryTestTargets[0];
    g_ContractTarget[rank2] = s_MasteryTestTargets[1];

    // Rank V: the final reward, a title and a nameplate, in the merc's chat.
    PrintToServer("[RENOWN MASTERY] Rank V paid, title put on by the API:");
    SayRenownMasteryTestRank(client, 5, true);
    AssertTrue("Rank V is the final reward", IsRenownMasteryFinal("Engineer Master", 5, false));
    AssertFalse("Rank IV is not", IsRenownMasteryFinal("Engineer Specialist", 4, false));
    AssertTrue("Grand Mercenary is a final reward", IsRenownMasteryFinal("Grand Mercenary", 1, true));

    // Keys that are not a class rank are skipped.
    AssertFalse("grand is not a class rank", SetRenownMasteryHeldKey(client, "grand:1"));
    AssertFalse("no Rank VI", SetRenownMasteryHeldKey(client, "engineer:6"));
    AssertFalse("no such class", SetRenownMasteryHeldKey(client, "civilian:1"));

    // Another kind of contract is never held back.
    g_ContractIds[rank1][0] = '#';
    AssertTrue("a contract that is no rank counts", RenownMasteryRankCounts(client, rank1));

    // A building put down after it was carried is not a new building.
    AssertFalse("no entity is no redeploy", IsRenownCarryDeployed(0));
    int sentry = CreateEntityByName("obj_sentrygun");
    if (sentry > MaxClients)
    {
        AssertFalse("a new building counts", IsRenownCarryDeployed(sentry));
        SetEntProp(sentry, Prop_Send, "m_bCarryDeploy", 1);
        AssertTrue("a carried building put down again does not", IsRenownCarryDeployed(sentry));
        int wasNew = g_RenownBuildingsNew;
        int wasMoved = g_RenownBuildingsMoved;
        Event built = CreateEvent("player_builtobject", true);
        if (built != null)
        {
            built.SetInt("index", sentry);
            AssertTrue("its event is left out", IsRenownRedeployedBuilding(built, "player_builtobject"));
            AssertEq("the log has it as moved", g_RenownBuildingsMoved, wasMoved + 1);
            SetEntProp(sentry, Prop_Send, "m_bCarryDeploy", 0);
            AssertFalse("a new building's event counts", IsRenownRedeployedBuilding(built, "player_builtobject"));
            AssertEq("the log has it as new", g_RenownBuildingsNew, wasNew + 1);
            built.Cancel();
        }
        g_RenownBuildingsNew = wasNew;
        g_RenownBuildingsMoved = wasMoved;

        // A kill with the Wrangler counts as the sentry's own.
        Event death = CreateEvent("player_death", true);
        if (death != null)
        {
            char weapon[64] = "wrangler_kill";
            death.SetInt("inflictor_entindex", sentry);
            SetEntProp(sentry, Prop_Send, "m_iUpgradeLevel", 3);
            SetEntProp(sentry, Prop_Send, "m_bMiniBuilding", 0);
            AssertTrue("a steered sentry is found", ReadRenownSteeredSentry(death, weapon, sizeof(weapon)));
            AssertStrEq("it is a level 3 sentry", weapon, "obj_sentrygun3");
            AssertFalse("a kill with its own name is left alone", ReadRenownSteeredSentry(death, weapon, sizeof(weapon)));
            death.Cancel();
        }
        RemoveEntity(sentry);
    }
    else
    {
        AssertTrue("a test sentry can be made", false);
    }

    for (int index = 0; index < RENOWN_MASTERY_TEST_RANKS; index++)
    {
        int contract = first + index;
        strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), savedIds[index]);
        strcopy(g_ContractCadence[contract], sizeof(g_ContractCadence[]), savedCadences[index]);
        g_ContractTarget[contract] = savedTargets[index];
        g_ContractParent[contract] = savedParents[index];
        g_ContractPeriod[client][contract] = savedPeriods[index];
        g_ContractProgress[client][contract] = savedProgress[index];
        g_ContractCompleted[client][contract] = savedCompleted[index];
        g_ContractShareBase[client][contract] = savedBases[index];
    }
    for (int index = 0; index < hiddenCount; index++)
    {
        g_ContractIds[hidden[index]][0] = 'c';
    }
    for (int index = 0; index < RENOWN_MASTERY_TRACKS; index++)
    {
        g_RenownMasteryHeld[client][index] = savedHeld[index];
        g_RenownMasteryDoneCheck[client][index] = savedDone[index];
    }
    g_RenownMasteryCheckBias = savedBias;
    g_ContractCount = first;

    // The charged robot tiers, on the same ranks.
    RunRenownChargeMasteryTests(client);
}
