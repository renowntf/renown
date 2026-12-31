#if defined _RENOWN_REVIVES_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_TESTS_INCLUDED

// Revives: the revive test command (RENOWN_TESTS builds only).
// Included from revives.inc.

#if defined RENOWN_TESTS
// sm_renown_test_revive (test build, MvM map, no players needed): the RED
// stand-in ("Renown Test Merc") dies next to a second RED stand-in, the
// helper. Checks that a revive marker appears for it and that the helper
// standing on the marker brings it back. Round 2 kills the revived merc
// again: a second death must give a new marker and a second revive.
// Round 3 dies the way a real player does: the owner's FL_FAKECLIENT flag is
// off while it dies, so TF2's Event_Killed treats it as a human, and the
// marker must be TF2's own, not one Renown made.
// Each marker's health is printed every 0.5 s: it must climb. Before 12 Dec
// 2026 it sat at 1 forever on the Linux servers (see revives_native.inc).
// Each revive must count once for the helper: one in the records and one in
// the "Hold the line" contract (renowntf/renown#140). The test says a wave
// runs, because a revive counts only in one.
// Prints "revive live: PASS|FAIL" lines, then "revive live: DONE failed=N"
// (bun tools/plugin-test.ts --live revive).
#define RENOWN_REVIVE_TEST_TAG "[RENOWN TEST] revive live:"
#define RENOWN_REVIVE_TEST_OWNER "Renown Test Merc"
#define RENOWN_REVIVE_TEST_HELPER "Renown Test Merc Helper"
#define RENOWN_REVIVE_TEST_ROUNDS 3
#define RENOWN_REVIVE_TEST_TF2_ROUND 3

// TF2 conditions that stop test damage from landing on a stand-in.
TFCond g_RenownTestShields[] = {
    TFCond_Ubercharged, TFCond_UberchargedHidden, TFCond_UberchargedCanteen,
    TFCond_UberchargedOnTakeDamage, TFCond_Bonked, TFCond_PreventDeath
};

int g_RenownReviveTestRound;
int g_RenownReviveTestFailed;
// Native heal was on when the test started. A revive that only finished
// because the stall guard switched to the fallback is still a failure: the
// native call did nothing.
bool g_RenownReviveTestNative;
int g_RenownReviveTestOwner;
int g_RenownReviveTestHelper;
int g_RenownReviveTestMarker = INVALID_ENT_REFERENCE;
float g_RenownReviveTestStart;
float g_RenownReviveTestDeathOrigin[3];
int g_RenownReviveTestRecord;
int g_RenownReviveTestCounted;
#define RENOWN_REVIVE_TEST_CONTRACT "season-revival-line"

// The helper's count on the revive contract, or -1 without the contract.
int GetRenownReviveTestCount(int helper)
{
    int contract = FindContractIndex(RENOWN_REVIVE_TEST_CONTRACT);
    return contract == -1 ? -1 : g_ContractProgress[helper][contract];
}

bool CheckRenownReviveTestCounts(int helper)
{
    int record = g_Stats[helper][Stat_Revives] - g_RenownReviveTestRecord;
    int before = g_RenownReviveTestCounted;
    int counted = GetRenownReviveTestCount(helper) - before;
    bool passed = record == 1 && before != -1 && counted == 1;
    PrintToServer("%s %s counts (round %d): the helper's records got %d revive, contract %s got %d (from %d)", RENOWN_REVIVE_TEST_TAG,
        passed ? "PASS" : "FAIL", g_RenownReviveTestRound, record, RENOWN_REVIVE_TEST_CONTRACT, counted, before);
    return passed;
}

int FindOrMakeRenownReviveTestClient(const char[] name)
{
    char current[MAX_NAME_LENGTH];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsFakeClient(client))
        {
            GetClientName(client, current, sizeof(current));
            if (StrEqual(current, name))
            {
                return client;
            }
        }
    }
    return CreateFakeClient(name);
}

void ReadyRenownReviveTestClient(int client)
{
    if (GetClientTeam(client) != view_as<int>(TFTeam_Red))
    {
        ChangeClientTeam(client, view_as<int>(TFTeam_Red));
    }
    if (TF2_GetPlayerClass(client) == TFClass_Unknown)
    {
        TF2_SetPlayerClass(client, TFClass_Soldier);
    }
    if (!IsPlayerAlive(client))
    {
        TF2_RespawnPlayer(client);
    }
}

// Ends the check: one DONE line, and the server quits when the runner asked.
void FinishRenownReviveTest()
{
    g_RenownWaveCountingTest = -1;
    PrintToServer("%s DONE failed=%d", RENOWN_REVIVE_TEST_TAG, g_RenownReviveTestFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
}

void FailRenownReviveTest()
{
    g_RenownReviveTestFailed++;
    FinishRenownReviveTest();
}

public Action Command_RenownTestRevive(int args)
{
    g_RenownReviveTestFailed = 0;
    int owner = FindOrMakeRenownReviveTestClient(RENOWN_REVIVE_TEST_OWNER);
    int helper = FindOrMakeRenownReviveTestClient(RENOWN_REVIVE_TEST_HELPER);
    if (owner <= 0 || helper <= 0)
    {
        PrintToServer("%s FAIL setup: could not make the two RED stand-ins", RENOWN_REVIVE_TEST_TAG);
        FailRenownReviveTest();
        return Plugin_Handled;
    }
    ReadyRenownReviveTestClient(owner);
    ReadyRenownReviveTestClient(helper);
    g_RenownReviveTestOwner = GetClientUserId(owner);
    g_RenownReviveTestHelper = GetClientUserId(helper);
    g_RenownReviveTestRound = 1;
    g_RenownWaveCountingTest = 1;
    // A stand-in has no saved state to wait for; without a Steam ID nothing
    // of it is saved either.
    g_StateLoaded[helper] = true;
    EnsureRenownReviveNative();
    g_RenownReviveTestNative = CanUseRenownReviveNative();
    PrintToServer("%s native marker heal %s; owner %d, helper %d", RENOWN_REVIVE_TEST_TAG,
        CanUseRenownReviveNative() ? "on" : "off (plugin fallback)", owner, helper);
    CreateTimer(1.0, Timer_RenownReviveTestKill, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

// A merc TF2 just respawned can carry a shield condition, so a test that
// hurts a stand-in strips those first and says which it found (the revive
// test here, the chaos blast in charge_tests.inc). Returns how many it removed.
int StripRenownTestShields(int client, const char[] tag)
{
    int removed = 0;
    for (int index = 0; index < sizeof(g_RenownTestShields); index++)
    {
        if (TF2_IsPlayerInCondition(client, g_RenownTestShields[index]))
        {
            PrintToServer("%s note: client %d had condition %d, removed before the test damage", tag, client, g_RenownTestShields[index]);
            TF2_RemoveCondition(client, g_RenownTestShields[index]);
            removed++;
        }
    }
    return removed;
}

// The owner's shields go first. If damage still does not kill, the test says
// why and uses a forced suicide.
void KillRenownReviveTestOwner(int owner)
{
    StripRenownTestShields(owner, RENOWN_REVIVE_TEST_TAG);
    SDKHooks_TakeDamage(owner, 0, 0, 5000.0, DMG_GENERIC);
    if (IsPlayerAlive(owner))
    {
        PrintToServer("%s note: damage did not kill owner %d (health %d, m_takedamage %d), forcing a suicide", RENOWN_REVIVE_TEST_TAG,
            owner, GetClientHealth(owner), GetEntProp(owner, Prop_Data, "m_takedamage"));
        ForcePlayerSuicide(owner);
    }
}

bool IsRenownReviveTestTf2Round()
{
    return g_RenownReviveTestRound == RENOWN_REVIVE_TEST_TF2_ROUND && IsMvMMap();
}

public Action Timer_RenownReviveTestKill(Handle timer)
{
    int owner = GetClientOfUserId(g_RenownReviveTestOwner);
    int helper = GetClientOfUserId(g_RenownReviveTestHelper);
    if (owner <= 0 || helper <= 0 || !IsPlayerAlive(owner) || !IsPlayerAlive(helper))
    {
        PrintToServer("%s FAIL setup: stand-ins not alive on RED (owner %d, helper %d)", RENOWN_REVIVE_TEST_TAG, owner, helper);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    if (!IsRenownPlayer(owner) || !IsRenownPlayer(helper))
    {
        PrintToServer("%s FAIL setup: the stand-ins do not count as Renown players", RENOWN_REVIVE_TEST_TAG);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    // The helper waits away from the body so the marker check sees no revive yet.
    float origin[3], away[3];
    GetClientAbsOrigin(owner, origin);
    away = origin;
    away[2] += 4000.0;
    TeleportEntity(helper, away, NULL_VECTOR, NULL_VECTOR);
    SetEntityMoveType(helper, MOVETYPE_NONE);
    g_RenownReviveTestDeathOrigin = origin;
    g_RenownReviveTestRecord = g_Stats[helper][Stat_Revives];
    g_RenownReviveTestCounted = GetRenownReviveTestCount(helper);
    // TF2 skips its own marker for bots (CTFPlayer::IsBot reads FL_FAKECLIENT).
    bool tf2Marker = IsRenownReviveTestTf2Round();
    int flags = GetEntityFlags(owner);
    if (tf2Marker)
    {
        SetEntityFlags(owner, flags & ~FL_FAKECLIENT);
    }
    KillRenownReviveTestOwner(owner);
    if (tf2Marker)
    {
        SetEntityFlags(owner, GetEntityFlags(owner) | (flags & FL_FAKECLIENT));
    }
    PrintToServer("%s round %d: owner %d killed at %.0f %.0f %.0f (alive=%d, %s)", RENOWN_REVIVE_TEST_TAG, g_RenownReviveTestRound, owner,
        origin[0], origin[1], origin[2], IsPlayerAlive(owner), tf2Marker ? "as a human, TF2 makes the marker" : "as a bot");
    CreateTimer(1.0, Timer_RenownReviveTestMarker, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownReviveTestMarker(Handle timer)
{
    int owner = GetClientOfUserId(g_RenownReviveTestOwner);
    int helper = GetClientOfUserId(g_RenownReviveTestHelper);
    if (owner <= 0 || helper <= 0)
    {
        PrintToServer("%s FAIL setup: a stand-in left", RENOWN_REVIVE_TEST_TAG);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    int marker = -1;
    int count = 0;
    while ((marker = FindEntityByClassname(marker, "entity_revive_marker")) != -1)
    {
        count++;
    }
    marker = FindReviveMarkerForOwner(owner);
    if (IsPlayerAlive(owner) || marker == -1)
    {
        PrintToServer("%s FAIL marker (round %d): owner alive=%d, tracked marker %d, %d entity_revive_marker in the map", RENOWN_REVIVE_TEST_TAG,
            g_RenownReviveTestRound, IsPlayerAlive(owner), marker, count);
        SetEntityMoveType(helper, MOVETYPE_WALK);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    char name[64];
    GetEntPropString(marker, Prop_Data, "m_iName", name, sizeof(name));
    bool madeByRenown = StrEqual(name, "renown_revive_marker");
    float origin[3];
    GetEntPropVector(marker, Prop_Send, "m_vecOrigin", origin);
    if (IsRenownReviveTestTf2Round() && madeByRenown)
    {
        PrintToServer("%s FAIL marker (round %d): Renown made the marker, the round needs TF2's own", RENOWN_REVIVE_TEST_TAG, g_RenownReviveTestRound);
        SetEntityMoveType(helper, MOVETYPE_WALK);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    PrintToServer("%s PASS marker (round %d): entity_revive_marker %d for dead RED client %d (%s), health %d/%d, %.0f units from the body, %d in the map",
        RENOWN_REVIVE_TEST_TAG, g_RenownReviveTestRound, marker, owner, madeByRenown ? "made by Renown" : "made by TF2",
        GetReviveMarkerHealth(marker), GetReviveMarkerMaxHealth(marker), GetVectorDistance(origin, g_RenownReviveTestDeathOrigin), count);

    // The helper steps onto the marker.
    SetEntityMoveType(helper, MOVETYPE_WALK);
    origin[2] += 8.0;
    TeleportEntity(helper, origin, NULL_VECTOR, view_as<float>({0.0, 0.0, 0.0}));
    g_RenownReviveTestMarker = EntIndexToEntRef(marker);
    g_RenownReviveTestStart = GetGameTime();
    CreateTimer(0.5, Timer_RenownReviveTestWatch, _, TIMER_FLAG_NO_MAPCHANGE | TIMER_REPEAT);
    return Plugin_Stop;
}

public Action Timer_RenownReviveTestWatch(Handle timer)
{
    int owner = GetClientOfUserId(g_RenownReviveTestOwner);
    int helper = GetClientOfUserId(g_RenownReviveTestHelper);
    float elapsed = GetGameTime() - g_RenownReviveTestStart;
    if (owner <= 0 || helper <= 0)
    {
        PrintToServer("%s FAIL revive: a stand-in left", RENOWN_REVIVE_TEST_TAG);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    int marker = EntRefToEntIndex(g_RenownReviveTestMarker);
    if (IsPlayerAlive(owner))
    {
        float origin[3];
        GetClientAbsOrigin(owner, origin);
        float distance = GetVectorDistance(origin, g_RenownReviveTestDeathOrigin);
        bool passed = distance <= 256.0 && (!g_RenownReviveTestNative || CanUseRenownReviveNative());
        PrintToServer("%s %s revive (round %d): client %d alive after %.1f s, %.0f units from where it died, marker %s, %d marker records left, native marker heal %s",
            RENOWN_REVIVE_TEST_TAG, passed ? "PASS" : "FAIL", g_RenownReviveTestRound, owner, elapsed, distance,
            marker == INVALID_ENT_REFERENCE ? "gone" : "still there", g_ReviveMarkers.Length, CanUseRenownReviveNative() ? "on" : "off");
        if (!CheckRenownReviveTestCounts(helper) || !passed)
        {
            FailRenownReviveTest();
        }
        else if (g_RenownReviveTestRound < RENOWN_REVIVE_TEST_ROUNDS)
        {
            g_RenownReviveTestRound++;
            CreateTimer(2.0, Timer_RenownReviveTestKill, _, TIMER_FLAG_NO_MAPCHANGE);
        }
        else
        {
            FinishRenownReviveTest();
        }
        return Plugin_Stop;
    }
    if (marker != INVALID_ENT_REFERENCE)
    {
        PrintToServer("%s marker health %d/%d after %.1f s", RENOWN_REVIVE_TEST_TAG, GetReviveMarkerHealth(marker), GetReviveMarkerMaxHealth(marker), elapsed);
    }
    else
    {
        PrintToServer("%s marker gone after %.1f s, owner still dead", RENOWN_REVIVE_TEST_TAG, elapsed);
    }
    if (elapsed > 20.0)
    {
        PrintToServer("%s FAIL revive (round %d): client %d still dead after %.0f s (marker %d)", RENOWN_REVIVE_TEST_TAG, g_RenownReviveTestRound, owner, elapsed, marker);
        FailRenownReviveTest();
        return Plugin_Stop;
    }
    return Plugin_Continue;
}

// The revive progress line (revives_hud.inc): unit suite "revive progress line".
public void RenownTest_ReviveHud()
{
    AssertEq("half way", GetRenownRevivePercent(31, 62), 50);
    AssertEq("rounds down", GetRenownRevivePercent(32, 62), 51);
    AssertEq("a fresh marker shows 1%", GetRenownRevivePercent(1, 62), 1);
    AssertEq("a sliver is 0%", GetRenownRevivePercent(1, 150), 0);
    AssertEq("almost full stays under 100", GetRenownRevivePercent(199, 200), 99);
    AssertEq("full", GetRenownRevivePercent(62, 62), 100);
    AssertEq("over full", GetRenownRevivePercent(70, 62), 100);
    AssertEq("no max health", GetRenownRevivePercent(5, 0), 0);
    AssertEq("no health", GetRenownRevivePercent(-3, 62), 0);

    char text[192];
    FormatRenownReviveBar(0, text, sizeof(text));
    AssertStrEq("empty bar", text, "[----------]");
    FormatRenownReviveBar(9, text, sizeof(text));
    AssertStrEq("9% fills no cell", text, "[----------]");
    FormatRenownReviveBar(10, text, sizeof(text));
    AssertStrEq("10% fills one cell", text, "[#---------]");
    FormatRenownReviveBar(52, text, sizeof(text));
    AssertStrEq("52% fills five", text, "[#####-----]");
    FormatRenownReviveBar(99, text, sizeof(text));
    AssertStrEq("99% leaves one cell", text, "[#########-]");
    FormatRenownReviveBar(100, text, sizeof(text));
    AssertStrEq("full bar", text, "[##########]");
    FormatRenownReviveBar(140, text, sizeof(text));
    AssertStrEq("never past full", text, "[##########]");
    char small[6];
    FormatRenownReviveBar(52, small, sizeof(small));
    AssertStrEq("a small buffer is cut, not overrun", small, "[####");

    FormatRenownReviveHelperLine("Reviving Scout", 52, 0, text, sizeof(text));
    AssertStrEq("one helper", text, "Reviving Scout  [#####-----] 52%");
    FormatRenownReviveHelperLine("Reviving Scout", 52, 1, text, sizeof(text));
    AssertStrEq("two helpers", text, "Reviving Scout with 1 other merc  [#####-----] 52%");
    FormatRenownReviveHelperLine("Reviving Scout", 52, 2, text, sizeof(text));
    AssertStrEq("three helpers", text, "Reviving Scout with 2 other mercs  [#####-----] 52%");
    FormatRenownReviveHelperLine("Getting the Civilian up", 75, 0, text, sizeof(text));
    AssertStrEq("the Civilian", text, "Getting the Civilian up  [#######---] 75%");

    FormatRenownReviveOwnerLine("Heavy", 0, 52, text, sizeof(text));
    AssertStrEq("downed merc, one helper", text, "Heavy is reviving you  52%");
    FormatRenownReviveOwnerLine("Heavy", 1, 52, text, sizeof(text));
    AssertStrEq("downed merc, two helpers", text, "Heavy and 1 more are reviving you  52%");
    FormatRenownReviveOwnerLine("100% Heavy", 2, 7, text, sizeof(text));
    AssertStrEq("a name with a percent sign", text, "100% Heavy and 2 more are reviving you  7%");

    // The heal sound is a loop: it may stop only with the helper's last beam.
    int helper = MaxClients + 1;
    AssertFalse("no beam, no heal sound", IsReviveHealSoundOn(helper));
    int record = g_ReviveMarkers.Push(INVALID_ENT_REFERENCE);
    g_ReviveMarkers.Set(record, 0, 1);
    g_ReviveMarkers.Set(record, 0, 2);
    g_ReviveMarkers.Set(record, -1, 3);
    g_ReviveMarkers.Set(record, helper, 4);
    AssertTrue("a beam on the helper has the heal sound", IsReviveHealSoundOn(helper));
    AssertFalse("nobody else has it", IsReviveHealSoundOn(helper + 1));
    g_ReviveMarkers.Erase(record);
    AssertFalse("gone with the beam", IsReviveHealSoundOn(helper));
}

// A revived merc is no field respawn: the full marker tells them apart.
public void RenownTest_ReviveMarkerFull()
{
    AssertFalse("no marker is no revive", IsRenownReviveMarkerFull(-1));
    int marker = CreateEntityByName("entity_revive_marker");
    AssertTrue("TF2 makes a revive marker", marker != -1);
    if (marker == -1)
    {
        return;
    }
    SetReviveMarkerMaxHealth(marker, 62);
    SetReviveMarkerHealth(marker, 1);
    AssertFalse("a fresh marker is a respawn", IsRenownReviveMarkerFull(marker));
    SetReviveMarkerHealth(marker, 61);
    AssertFalse("one point short is a respawn", IsRenownReviveMarkerFull(marker));
    SetReviveMarkerHealth(marker, 62);
    AssertTrue("a full marker is a revive", IsRenownReviveMarkerFull(marker));
    SetReviveMarkerHealth(marker, 70);
    AssertTrue("past full too", IsRenownReviveMarkerFull(marker));
    RemoveEntity(marker);
}
#endif
