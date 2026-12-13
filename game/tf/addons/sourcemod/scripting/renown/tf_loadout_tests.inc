#if defined _RENOWN_TF_LOADOUT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TF_LOADOUT_TESTS_INCLUDED

// The TF2 loadout reports: unit tests (RENOWN_TESTS builds only).
// Included from tf_loadout.inc.

#if defined RENOWN_TESTS
#include <testing>

#define RENOWN_TF_TEST_CLIENT 1
#define RENOWN_TF_TEST_SOLDIER 3
#define RENOWN_TF_TEST_HEAVY 6
#define RENOWN_TF_TEST_NOW 1000000

void SetRenownTfTestSet(int classIndex, const char[] name)
{
    int client = RENOWN_TF_TEST_CLIENT;
    g_TfLoadoutClass[client] = classIndex;
    g_TfLoadoutCount[client] = 1;
    g_TfLoadoutDefindex[client][0] = 18;
    g_TfLoadoutQuality[client][0] = 6;
    g_TfLoadoutSlot[client][0] = 0;
    for (int detail = 0; detail < RenownTfDetail_Count; detail++)
    {
        g_TfLoadoutDetail[client][0][detail] = 0;
    }
    g_TfLoadoutDetail[client][0][RenownTfDetail_Position] = RenownTfPositionForSlot(0);
    strcopy(g_TfLoadoutName[client][0], RENOWN_TF_LOADOUT_NAME, name);
    g_TfLoadoutHash[client] = HashRenownTfLoadout(client);
}

// Uses the real per-client state: a test build is never a live server.
public void RenownTest_TfLoadout()
{
    // TF2's loadout slots as the API's positions, in its order.
    AssertStrEq("slot 0 is the primary", g_RenownTfPositions[RenownTfPositionForSlot(0) - 1], "primary");
    AssertStrEq("slot 1 is the secondary", g_RenownTfPositions[RenownTfPositionForSlot(1) - 1], "secondary");
    AssertStrEq("slot 2 is the melee", g_RenownTfPositions[RenownTfPositionForSlot(2) - 1], "melee");
    AssertStrEq("slot 4 is the building", g_RenownTfPositions[RenownTfPositionForSlot(4) - 1], "building");
    AssertStrEq("slot 5 is the pda", g_RenownTfPositions[RenownTfPositionForSlot(5) - 1], "pda");
    AssertStrEq("slot 6 is the pda2", g_RenownTfPositions[RenownTfPositionForSlot(6) - 1], "pda2");
    AssertStrEq("slot 7 is the head", g_RenownTfPositions[RenownTfPositionForSlot(7) - 1], "head");
    AssertStrEq("slot 8 is the misc", g_RenownTfPositions[RenownTfPositionForSlot(8) - 1], "misc");
    AssertStrEq("slot 10 is the misc2", g_RenownTfPositions[RenownTfPositionForSlot(10) - 1], "misc2");
    AssertEq("the utility slot is not worn", RenownTfPositionForSlot(3), -1);
    AssertEq("the action slot is not worn", RenownTfPositionForSlot(9), -1);
    AssertEq("no slot is not worn", RenownTfPositionForSlot(-1), -1);

    int client = RENOWN_TF_TEST_CLIENT;
    int now = RENOWN_TF_TEST_NOW;
    ResetRenownTfLoadoutClient(client);

    // Equal sets hash equal; a detail changes the hash.
    SetRenownTfTestSet(RENOWN_TF_TEST_SOLDIER, "");
    int plain = g_TfLoadoutHash[client];
    AssertTrue("a hash is never 0", plain != 0);
    SetRenownTfTestSet(RENOWN_TF_TEST_SOLDIER, "");
    AssertEq("the same set hashes the same", g_TfLoadoutHash[client], plain);

    // Only a changed set, at most once a minute per class.
    AssertTrue("a set never sent is due", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now));
    MarkRenownTfLoadoutSent(client, RENOWN_TF_TEST_SOLDIER, now);
    AssertFalse("an unchanged set is not sent again", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now + 600));
    SetRenownTfTestSet(RENOWN_TF_TEST_SOLDIER, "Named");
    AssertTrue("a custom name changes the set", g_TfLoadoutHash[client] != plain);
    AssertFalse("a change inside the minute waits", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now + 59));
    AssertTrue("and is due once the minute is over", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now + 60));
    SetRenownTfTestSet(RENOWN_TF_TEST_SOLDIER, "");
    AssertFalse("a change undone inside the minute is never sent", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now + 60));

    // A failed sync sends the set again, still once a minute.
    SetRenownTfTestSet(RENOWN_TF_TEST_SOLDIER, "Named");
    MarkRenownTfLoadoutSent(client, RENOWN_TF_TEST_SOLDIER, now + 60);
    ForgetRenownTfLoadoutSent(client);
    AssertFalse("a failed sync waits for its minute", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now + 119));
    AssertTrue("then sends the set again", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_SOLDIER, now + 120));

    // Each class has its own minute.
    SetRenownTfTestSet(RENOWN_TF_TEST_HEAVY, "Named");
    AssertTrue("another class is due at once", IsRenownTfLoadoutDue(client, RENOWN_TF_TEST_HEAVY, now + 61));

    // A merc who leaves is forgotten.
    ResetRenownTfLoadoutClient(client);
    AssertEq("a reset forgets the class", g_TfLoadoutClass[client], 0);
    AssertEq("a reset forgets what was sent", g_TfLoadoutSentAt[client][RENOWN_TF_TEST_SOLDIER], 0);

    CheckRenownTfLoadoutStrange();
}

// A Strange item's kill eater attributes, as tf2attributes reads them off the
// backpack item: a count's float carries the whole number's bits.
void CheckRenownTfLoadoutStrange()
{
    int ids[RENOWN_TF_LOADOUT_SOC_ATTRIBUTES];
    float values[RENOWN_TF_LOADOUT_SOC_ATTRIBUTES];
    int details[RenownTfDetail_Count];
    int count = 0;
    ids[count] = 380; values[count++] = 39.0;
    ids[count] = 214; values[count++] = view_as<float>(8500);
    ids[count] = 379; values[count++] = view_as<float>(56);
    ids[count] = 142; values[count++] = 3100495.0;
    ids[count] = 381; values[count++] = view_as<float>(12);
    ReadRenownTfStrange(details, ids, values, count);
    AssertEq("the own count", details[RenownTfDetail_Strange], 8500);
    AssertEq("no score type is kills", details[RenownTfDetail_Strange + 1], 0 + 1);
    AssertEq("no second counter", details[RenownTfDetail_Strange + 3], 0);
    AssertEq("the first part's count", details[RenownTfDetail_Strange + 6], 56);
    AssertEq("the first part's score type", details[RenownTfDetail_Strange + 7], 39 + 1);
    AssertEq("a part without a score type is left out", details[RenownTfDetail_Strange + 9], 0);

    for (int detail = 0; detail < RenownTfDetail_Count; detail++)
    {
        details[detail] = 0;
    }
    count = 0;
    ids[count] = 379; values[count++] = view_as<float>(56);
    ids[count] = 380; values[count++] = 39.0;
    ReadRenownTfStrange(details, ids, values, count);
    AssertEq("parts without the own counter are no Strange", details[RenownTfDetail_Strange + 1], 0);

    count = 0;
    ids[count] = 214; values[count++] = view_as<float>(5);
    ids[count] = 292; values[count++] = 2000.0;
    details[RenownTfDetail_Strange + 1] = 0;
    ReadRenownTfStrange(details, ids, values, count);
    AssertEq("an unknown score type is left out", details[RenownTfDetail_Strange + 1], 0);
}
#endif
