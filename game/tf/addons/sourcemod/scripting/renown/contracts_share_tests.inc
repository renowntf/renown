#if defined _RENOWN_CONTRACTS_SHARE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_SHARE_TESTS_INCLUDED

// Self-tests for contracts_share.inc: a count shared from the merc's other
// servers raises this server's count, plus what the merc earned here, once.
// The test contract is made up and sits past the loaded list; everything it
// touches is put back.

static void SetRenownShareTestContract(int contract, const char[] cadence, int target)
{
    strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), "renown-share-test");
    strcopy(g_ContractCadence[contract], sizeof(g_ContractCadence[]), cadence);
    g_ContractTarget[contract] = target;
    g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
}

static void SetRenownShareTestMerc(int client, int contract, int progress, int base)
{
    g_ContractPeriod[client][contract] = 0;
    g_ContractProgress[client][contract] = progress;
    g_ContractCompleted[client][contract] = false;
    g_ContractShareBase[client][contract] = base;
}

public void RenownTest_ContractShare()
{
    int client = 1;
    int contract = g_ContractCount;
    if (contract >= RENOWN_MAX_CONTRACTS)
    {
        AssertTrue("room for a test contract", false);
        return;
    }
    char savedId[RENOWN_CONTRACT_ID_LENGTH];
    strcopy(savedId, sizeof(savedId), g_ContractIds[contract]);
    char savedCadence[16];
    strcopy(savedCadence, sizeof(savedCadence), g_ContractCadence[contract]);
    int savedTarget = g_ContractTarget[contract];
    int savedParent = g_ContractParent[contract];
    int savedPeriod = g_ContractPeriod[client][contract];
    int savedProgress = g_ContractProgress[client][contract];
    bool savedCompleted = g_ContractCompleted[client][contract];
    int savedBase = g_ContractShareBase[client][contract];
    g_ContractCount = contract + 1;

    // Joined at 4, earned 3 here; the other server says 10: 10 + 3.
    SetRenownShareTestContract(contract, "", 50);
    SetRenownShareTestMerc(client, contract, 7, 4);
    AssertTrue("a higher count raises", RaiseRenownSharedContract(client, contract, 0, 10));
    AssertEq("raised to the shared count plus what was earned here", g_ContractProgress[client][contract], 13);
    AssertEq("the shared count is the new base", g_ContractShareBase[client][contract], 10);
    AssertFalse("not done below the goal", g_ContractCompleted[client][contract]);

    // The same answer again adds nothing.
    AssertFalse("the same share twice raises once", RaiseRenownSharedContract(client, contract, 0, 10));
    AssertEq("still 13", g_ContractProgress[client][contract], 13);

    // Earned 2 more here, then a later share of the same count: 15 stays.
    g_ContractProgress[client][contract] = 15;
    AssertFalse("an unchanged share keeps the count", RaiseRenownSharedContract(client, contract, 0, 10));
    AssertEq("still 15", g_ContractProgress[client][contract], 15);

    // This server ahead: a lower share changes nothing.
    SetRenownShareTestMerc(client, contract, 20, 20);
    AssertFalse("a lower count does not raise", RaiseRenownSharedContract(client, contract, 0, 12));
    AssertEq("still 20", g_ContractProgress[client][contract], 20);

    // Past the goal: done at the goal, no more.
    SetRenownShareTestMerc(client, contract, 5, 0);
    AssertTrue("a share past the goal raises", RaiseRenownSharedContract(client, contract, 0, 48));
    AssertEq("held at the goal", g_ContractProgress[client][contract], 50);
    AssertTrue("done at the goal", g_ContractCompleted[client][contract]);
    AssertFalse("a done contract takes no share", RaiseRenownSharedContract(client, contract, 0, 60));

    // Another period: last period's count never raises this one.
    SetRenownShareTestMerc(client, contract, 1, 0);
    AssertFalse("another period does not raise", RaiseRenownSharedContract(client, contract, 3, 30));
    AssertEq("still 1", g_ContractProgress[client][contract], 1);

    // A daily contract counts in today's period only.
    SetRenownShareTestContract(contract, "daily", 50);
    SetRenownShareTestMerc(client, contract, 0, 0);
    int today = GetTime() / 86400;
    AssertFalse("yesterday's daily count does not raise", RaiseRenownSharedContract(client, contract, today - 1, 9));
    AssertTrue("today's daily count raises", RaiseRenownSharedContract(client, contract, today, 9));
    AssertEq("daily raised", g_ContractProgress[client][contract], 9);

    // A team loop contract starts over on its own and is never shared.
    SetRenownShareTestContract(contract, "loop", 50);
    SetRenownShareTestMerc(client, contract, 0, 0);
    AssertFalse("a loop contract is never raised", RaiseRenownSharedContract(client, contract, 0, 9));

    // The team message has one text: a count only when all have the same.
    char shared[32];
    int counts[3] = { 4, 4, 4 };
    FormatRenownSharedCount(counts, 3, 50, shared, sizeof(shared));
    AssertStrEq("the team message shows a count all have", shared, "4 / 50");
    counts[2] = 9;
    FormatRenownSharedCount(counts, 3, 50, shared, sizeof(shared));
    AssertStrEq("and the goal when they differ", shared, "Goal: 50");

    // Nothing to raise: a missing contract or no count.
    AssertFalse("no contract", RaiseRenownSharedContract(client, -1, 0, 9));
    AssertFalse("no count", RaiseRenownSharedContract(client, contract, 0, 0));

    strcopy(g_ContractIds[contract], sizeof(g_ContractIds[]), savedId);
    strcopy(g_ContractCadence[contract], sizeof(g_ContractCadence[]), savedCadence);
    g_ContractTarget[contract] = savedTarget;
    g_ContractParent[contract] = savedParent;
    g_ContractPeriod[client][contract] = savedPeriod;
    g_ContractProgress[client][contract] = savedProgress;
    g_ContractCompleted[client][contract] = savedCompleted;
    g_ContractShareBase[client][contract] = savedBase;
    g_ContractCount = contract;
}

// The team message: plain words, and the objective that counts every second
// shows once in 30 (contracts_events.inc).
public void RenownTest_TeamContractMessage()
{
    char words[64];
    GetRenownObjectiveWords("raid-point", words, sizeof(words));
    AssertStrEq("a raid point in words", words, "Points captured");
    GetRenownObjectiveWords("protect-engineer", words, sizeof(words));
    AssertStrEq("the seconds in words", words, "Seconds kept alive");
    GetRenownObjectiveWords("some-new-id", words, sizeof(words));
    AssertStrEq("an id without words is not shown", words, "");

    int saved = g_RenownProtectSeconds;
    g_RenownProtectSeconds = 0;
    int shown = 0;
    for (int second = 0; second < 60; second++)
    {
        shown += ShowRenownObjectiveStep("protect-engineer") ? 1 : 0;
    }
    AssertEq("a minute alive shows twice", shown, 2);
    AssertTrue("every raid point shows", ShowRenownObjectiveStep("raid-point") && ShowRenownObjectiveStep("raid-point"));
    g_RenownProtectSeconds = saved;
}

#include "renown/contracts_saved_tests.inc"
