#if defined _RENOWN_SURGES_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SURGES_TESTS_INCLUDED

// Surge events: unit tests (RENOWN_TESTS builds only). Included from
// surges_claims.inc.

#if defined RENOWN_TESTS
public void RenownTest_SurgeEffects()
{
    AssertEq("double_xp is a Rush", view_as<int>(RenownSurgeKindFromName("double_xp")), view_as<int>(Surge_DoubleXp));
    AssertEq("overcharge is a Storm", view_as<int>(RenownSurgeKindFromName("overcharge")), view_as<int>(Surge_Overcharge));
    AssertEq("anything else is none", view_as<int>(RenownSurgeKindFromName("credit")), view_as<int>(Surge_None));
    char name[16];
    GetRenownSurgeKindName(Surge_Overcharge, name, sizeof(name));
    AssertStrEq("a Storm reports as overcharge", name, "overcharge");
    GetRenownSurgeKindName(Surge_DoubleXp, name, sizeof(name));
    AssertStrEq("a Rush reports as double_xp", name, "double_xp");

    // Storm: 3x the charged robots, 600 in 1000 at most.
    AssertEq("wave 1 rate x3", GetRenownStormChargePerMille(110), 330);
    AssertEq("200 goes to the cap", GetRenownStormChargePerMille(200), 600);
    AssertEq("the cap holds", GetRenownStormChargePerMille(280), 600);
    // And the classes go 70 / 22 / 8.
    AssertEq("roll 70 Overcharged", view_as<int>(GetRenownStormChargeForRoll(70)), view_as<int>(Tier_Overcharged));
    AssertEq("roll 71 Australium", view_as<int>(GetRenownStormChargeForRoll(71)), view_as<int>(Tier_Megacharged));
    AssertEq("roll 92 Australium", view_as<int>(GetRenownStormChargeForRoll(92)), view_as<int>(Tier_Megacharged));
    AssertEq("roll 93 Cursed", view_as<int>(GetRenownStormChargeForRoll(93)), view_as<int>(Tier_Chaos));
    AssertEq("a Rush caps at 3000", GetRenownSurgeCap(Surge_DoubleXp), 3000);
    AssertEq("a Storm caps at 10000", GetRenownSurgeCap(Surge_Overcharge), 10000);
}

public void RenownTest_SurgePlan()
{
    // The live plan is put back after.
    int savedCount = g_RenownSurgePlanCount;
    int savedAt = g_RenownSurgePlanAt;
    int savedOffset = g_RenownSurgeClockOffset;
    char savedIds[RENOWN_SURGE_PLAN_MAX][RENOWN_SURGE_ID_LENGTH];
    RenownSurgeKind savedKinds[RENOWN_SURGE_PLAN_MAX];
    int savedStarts[RENOWN_SURGE_PLAN_MAX], savedEnds[RENOWN_SURGE_PLAN_MAX];
    for (int index = 0; index < RENOWN_SURGE_PLAN_MAX; index++)
    {
        strcopy(savedIds[index], RENOWN_SURGE_ID_LENGTH, g_RenownSurgePlanIds[index]);
        savedKinds[index] = g_RenownSurgePlanKinds[index];
        savedStarts[index] = g_RenownSurgePlanStarts[index];
        savedEnds[index] = g_RenownSurgePlanEnds[index];
    }

    int now = GetTime();
    g_RenownSurgeClockOffset = 0;
    g_RenownSurgePlanAt = now;
    AssertTrue("a Rush is an event", SetRenownSurgePlanEntry(0, "dxp-20261213-1", "double_xp", now - 60, now + 240));
    AssertTrue("a Storm is an event", SetRenownSurgePlanEntry(1, "ocs-20261213-1", "overcharge", now + 3600, now + 4500));
    AssertFalse("an unknown kind is not", SetRenownSurgePlanEntry(2, "x-1", "credit", now, now + 60));
    AssertFalse("an end before the start is not", SetRenownSurgePlanEntry(2, "dxp-20261213-2", "double_xp", now + 60, now));
    g_RenownSurgePlanCount = 2;

    AssertEq("the Rush is on", FindRenownSurgeAt(now), 0);
    AssertEq("the Storm is next", FindRenownNextSurge(now), 1);
    AssertEq("nothing at the Rush's end", FindRenownSurgeAt(now + 240), -1);
    AssertEq("the Storm in its window", FindRenownSurgeAt(now + 3600), 1);
    AssertEq("a Rush is on", view_as<int>(GetRenownActiveSurge()), view_as<int>(Surge_DoubleXp));
    char line[96];
    AssertTrue("the menu has a line", FormatRenownSurgeLine(line, sizeof(line)));
    AssertTrue("the line names the Rush", StrContains(line, "Double XP Rush: on, 4:00 left") == 0 || StrContains(line, "Double XP Rush: on, 3:59 left") == 0);

    // Half an hour with no answer: the plan is not believed.
    g_RenownSurgePlanAt = now - RENOWN_SURGE_PLAN_STALE_SECONDS - 1;
    AssertEq("a stale plan has nothing on", FindRenownSurgeAt(now), -1);
    AssertEq("and nothing next", FindRenownNextSurge(now), -1);
    AssertFalse("and no menu line", FormatRenownSurgeLine(line, sizeof(line)));

#if defined _ripext_included_
    // The API's answer: the clock offset, the event on and the ones coming.
    JSONObject answer = new JSONObject();
    answer.SetInt("nowUnix", now + 7);
    JSONObject active = new JSONObject();
    active.SetString("id", "dxp-20261213-3");
    active.SetString("kind", "double_xp");
    active.SetInt("startsAtUnix", now - 10);
    active.SetInt("endsAtUnix", now + 290);
    answer.Set("active", active);
    delete active;
    JSONArray upcoming = new JSONArray();
    JSONObject storm = new JSONObject();
    storm.SetString("id", "ocs-20261213-2");
    storm.SetString("kind", "overcharge");
    storm.SetInt("startsAtUnix", now + 1800);
    storm.SetInt("endsAtUnix", now + 2700);
    upcoming.Push(storm);
    delete storm;
    answer.Set("upcoming", upcoming);
    delete upcoming;
    ReadRenownSurgesAnswer(answer);
    delete answer;
    AssertEq("the clock offset", g_RenownSurgeClockOffset, 7);
    AssertEq("two events kept", g_RenownSurgePlanCount, 2);
    AssertStrEq("the one on first", g_RenownSurgePlanIds[0], "dxp-20261213-3");
    AssertEq("the Storm second", view_as<int>(g_RenownSurgePlanKinds[1]), view_as<int>(Surge_Overcharge));
    AssertEq("the answer is believed", FindRenownSurgeAt(RenownSurgeNow()), 0);
#endif

    g_RenownSurgePlanCount = savedCount;
    g_RenownSurgePlanAt = savedAt;
    g_RenownSurgeClockOffset = savedOffset;
    for (int index = 0; index < RENOWN_SURGE_PLAN_MAX; index++)
    {
        strcopy(g_RenownSurgePlanIds[index], RENOWN_SURGE_ID_LENGTH, savedIds[index]);
        g_RenownSurgePlanKinds[index] = savedKinds[index];
        g_RenownSurgePlanStarts[index] = savedStarts[index];
        g_RenownSurgePlanEnds[index] = savedEnds[index];
    }
}

// Who was told of the event on: each connection once, a late one too.
// Part of RenownTest_SurgeClaims.
void TestRenownSurgeHeard()
{
    int saved[MAXPLAYERS + 1];
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        saved[client] = g_RenownSurgeHeardUserId[client];
    }
    ForgetRenownSurgeHeard();
    AssertTrue("a merc is told of the event on", TakeRenownSurgeHeard(1, 41));
    AssertFalse("and not a second time", TakeRenownSurgeHeard(1, 41));
    AssertTrue("a merc who joins later is told too", TakeRenownSurgeHeard(2, 57));
    AssertTrue("and the next merc in the first one's slot", TakeRenownSurgeHeard(1, 63));
    ForgetRenownSurgeHeard();
    AssertTrue("the next event is told again", TakeRenownSurgeHeard(2, 57));
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownSurgeHeardUserId[client] = saved[client];
    }
}

public void RenownTest_SurgeClaims()
{
    TestRenownSurgeHeard();
    // Slot 0 is the server's own, never a merc's.
    int client = 0;
    int userId = -7;
    ClearRenownSurgeClaims(client, userId);
    int slot = client * RENOWN_SURGE_CLAIMS_MAX;

    AssertEq("a bonus is reported", AddRenownSurgeClaim(client, userId, "dxp-20261213-1", Surge_DoubleXp, 2000, 1000, 120), 120);
    AssertEq("a second adds up", AddRenownSurgeClaim(client, userId, "dxp-20261213-1", Surge_DoubleXp, 2000, 1100, 80), 80);
    AssertEq("one slot for the event", g_RenownSurgeClaimXp[slot], 200);
    AssertEq("the first bonus time stays", g_RenownSurgeClaimFirst[slot], 1000);
    AssertEq("the last bonus time moves", g_RenownSurgeClaimLast[slot], 1100);
    AssertEq("up to the cap only", AddRenownSurgeClaim(client, userId, "dxp-20261213-1", Surge_DoubleXp, 2000, 1200, 5000), 2800);
    AssertEq("nothing past the cap", AddRenownSurgeClaim(client, userId, "dxp-20261213-1", Surge_DoubleXp, 2000, 1300, 10), 0);
    AssertEq("a Storm has its own slot", AddRenownSurgeClaim(client, userId, "ocs-20261213-1", Surge_Overcharge, 9000, 8000, 300), 300);
    AssertStrEq("in the next slot", g_RenownSurgeClaimIds[slot + 1], "ocs-20261213-1");
    AssertEq("no bonus without an event", AddRenownSurgeClaim(client, userId, "", Surge_DoubleXp, 2000, 1000, 10), 0);

    // A sync built after the Rush ended carried its last total.
    ForgetRenownSettledSurgeClaims(client, 1999);
    AssertStrEq("not before the end", g_RenownSurgeClaimIds[slot], "dxp-20261213-1");
    g_RenownSurgeSyncBuiltAt[client] = 2000;
    g_RenownSurgeSyncNumber[client] = 5;
    AnswerRenownSurgeClaims(client, 5, false);
    AssertStrEq("not when the API could not save it", g_RenownSurgeClaimIds[slot], "dxp-20261213-1");
    AnswerRenownSurgeClaims(client, 4, true);
    AssertStrEq("not by the answer to an earlier sync", g_RenownSurgeClaimIds[slot], "dxp-20261213-1");
    AnswerRenownSurgeClaims(client, 5, true);
    AssertEq("the ended Rush is settled", strlen(g_RenownSurgeClaimIds[slot]), 0);
    AssertStrEq("the Storm still runs", g_RenownSurgeClaimIds[slot + 1], "ocs-20261213-1");

    // Four events and a fifth: the one that ended first gives way.
    AddRenownSurgeClaim(client, userId, "dxp-20261213-2", Surge_DoubleXp, 3000, 2500, 10);
    AddRenownSurgeClaim(client, userId, "dxp-20261213-3", Surge_DoubleXp, 4000, 3500, 10);
    AddRenownSurgeClaim(client, userId, "dxp-20261213-4", Surge_DoubleXp, 5000, 4500, 10);
    AddRenownSurgeClaim(client, userId, "dxp-20261213-5", Surge_DoubleXp, 6000, 5500, 10);
    bool kept = false;
    bool replaced = true;
    for (int index = slot; index < slot + RENOWN_SURGE_CLAIMS_MAX; index++)
    {
        kept = kept || StrEqual(g_RenownSurgeClaimIds[index], "dxp-20261213-5");
        replaced = replaced && !StrEqual(g_RenownSurgeClaimIds[index], "dxp-20261213-2");
    }
    AssertTrue("the new event is kept", kept);
    AssertTrue("the earliest end gave way", replaced);

    // A new merc in the slot starts with nothing.
    AddRenownSurgeClaim(client, userId - 1, "dxp-20261213-6", Surge_DoubleXp, 7000, 6500, 10);
    AssertStrEq("the new connection's own event", g_RenownSurgeClaimIds[slot], "dxp-20261213-6");
    AssertEq("nothing of the last merc", strlen(g_RenownSurgeClaimIds[slot + 1]), 0);

    ClearRenownSurgeClaims(client, 0);
}
#endif
