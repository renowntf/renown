#if defined _RENOWN_SQ_MORE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_MORE_TESTS_INCLUDED

// Tests of the director's pick and of the side quests in sidequest/more.inc:
// their rules alone (rules_more.inc), their models and sounds, and their step
// of the live check. Run from sidequest_tests.inc.

void RunRenownSqMoreTests()
{
    RunRenownTestSuite("side quest picks", RenownTest_SideQuestPicks);
    RunRenownTestSuite("side quest rules, second batch", RenownTest_SqMoreRules);
    RunRenownTestSuite("side quest route and line", RenownTest_SqMoreRoute);
    RunRenownTestSuite("side quest files and rewards", RenownTest_SqMoreFiles);
}

public void RenownTest_SideQuestPicks()
{
    int all = (1 << SQ_KIND_COUNT) - 1;
    bool repeats = false;
    bool none = false;
    int seen = 0;
    for (int last = SQ_KIND_NONE; last < SQ_KIND_COUNT; last++)
    {
        for (int roll = 0; roll < 3 * SQ_KIND_COUNT; roll++)
        {
            int kind = SqPickKind(all, last, roll);
            repeats = repeats || kind == last;
            none = none || kind == SQ_KIND_NONE;
            if (last == SQ_KIND_NONE && kind != SQ_KIND_NONE)
            {
                seen |= 1 << kind;
            }
        }
    }
    AssertFalse("the same kind never comes twice in a row", repeats);
    AssertFalse("with kinds to pick, one always comes", none);
    AssertEq("every kind can come", seen, all);

    int noEscort = all & ~(1 << SQ_KIND_ESCORT);
    bool escort = false;
    for (int roll = 0; roll < 20; roll++)
    {
        escort = escort || SqPickKind(noEscort, SQ_KIND_NONE, roll) == SQ_KIND_ESCORT;
    }
    AssertFalse("a kind the map cannot host never comes", escort);
    AssertEq("of two, the other one comes", SqPickKind((1 << SQ_KIND_DEFEND) | (1 << SQ_KIND_CAPTURE), SQ_KIND_DEFEND, 7), SQ_KIND_CAPTURE);
    AssertEq("only the last kind fits: none comes", SqPickKind(1 << SQ_KIND_DEFEND, SQ_KIND_DEFEND, 3), SQ_KIND_NONE);
    AssertEq("nothing fits: none comes", SqPickKind(0, SQ_KIND_NONE, 3), SQ_KIND_NONE);
    AssertTrue("a negative roll still picks", SqPickKind(all, SQ_KIND_NONE, -7) != SQ_KIND_NONE);

    int counts[10];
    AssertEq("no robots, no class to destroy", SqMostCommonClass(counts), 0);
    counts[view_as<int>(TFClass_Scout)] = 1;
    counts[view_as<int>(TFClass_Heavy)] = 3;
    AssertEq("the class most on the field", SqMostCommonClass(counts), view_as<int>(TFClass_Heavy));
    counts[view_as<int>(TFClass_Scout)] = 3;
    AssertEq("a tie goes to the first class", SqMostCommonClass(counts), view_as<int>(TFClass_Scout));
}

public void RenownTest_SqMoreRules()
{
    AssertEq("a goal not reached yet goes on", SqGoalResult(2, 5, false, false), 0);
    AssertEq("a goal reached is done", SqGoalResult(5, 5, false, false), 1);
    AssertEq("reached in the last second is still done", SqGoalResult(5, 5, false, true), 1);
    AssertEq("the clock ran out: failed", SqGoalResult(4, 5, false, true), -1);
    AssertEq("a broken rule fails, whatever the count", SqGoalResult(5, 5, true, false), -1);

    AssertTrue("revive: one merc fills it", SqReviveStep(1.0, 1, 0.5) == 1.5);
    AssertTrue("revive: two are twice as fast", SqReviveStep(1.0, 2, 0.5) == 2.0);
    AssertTrue("revive: past three, no faster", SqReviveStep(1.0, 8, 0.5) == 2.5);
    AssertTrue("revive: nobody there, it slips back", SqReviveStep(1.0, 0, 1.0) == 0.5);
    AssertTrue("revive: never below 0", SqReviveStep(0.1, 0, 1.0) == 0.0);

    AssertTrue("fewer credits at the station: bought", SqBoughtUpgrade(500, 100, true));
    AssertFalse("fewer credits somewhere else: not", SqBoughtUpgrade(500, 100, false));
    AssertFalse("a refund is no purchase", SqBoughtUpgrade(100, 500, true));
    AssertFalse("nor is the first look at a merc", SqBoughtUpgrade(-1, 100, true));

    AssertEq("XP under the cap stays", SqCappedXp(300, 500), 300);
    AssertEq("XP over the cap stops at it", SqCappedXp(900, 500), 500);
    AssertEq("a cap of 0 is no cap", SqCappedXp(900, 0), 900);

    AssertTrue("halfway", SqShareOf(30.0, 60.0) == 0.5);
    AssertTrue("never past the end", SqShareOf(90.0, 60.0) == 1.0);
    AssertTrue("never before the start", SqShareOf(-5.0, 60.0) == 0.0);
}

public void RenownTest_SqMoreRoute()
{
    // 100 units east, then 200 north.
    float route[3][3] = { { 0.0, 0.0, 0.0 }, { 100.0, 0.0, 0.0 }, { 100.0, 200.0, 0.0 } };
    float point[3], yaw;
    AssertFalse("a route of one point leads nowhere", SqRouteAt(route, 1, 10.0, point, yaw));
    AssertTrue("a route has a point", SqRouteAt(route, 3, 50.0, point, yaw));
    AssertEq("50 along: on the first leg", RoundToNearest(point[0]), 50);
    AssertEq("facing east", RoundToNearest(yaw), 0);
    SqRouteAt(route, 3, 150.0, point, yaw);
    AssertEq("150 along: on the second leg", RoundToNearest(point[1]), 50);
    AssertEq("facing north", RoundToNearest(yaw), 90);
    SqRouteAt(route, 3, 9999.0, point, yaw);
    AssertEq("past the end: the end", RoundToNearest(point[1]), 200);

    float middle[3], from[3], to[3];
    float ahead[3] = { 1.0, 0.0, 0.0 };
    from[0] = -10.0;
    to[0] = 10.0;
    AssertTrue("a robot walks over the line", SqLinePassed(from, to, middle, ahead, 100.0, 160.0));
    AssertFalse("one that walks back does not count", SqLinePassed(to, from, middle, ahead, 100.0, 160.0));
    to[1] = 150.0;
    AssertFalse("nor one that goes around its end", SqLinePassed(from, to, middle, ahead, 100.0, 160.0));
    to[1] = 0.0;
    to[2] = 400.0;
    AssertFalse("nor one far above it", SqLinePassed(from, to, middle, ahead, 100.0, 160.0));
    to[2] = 0.0;
    to[0] = 900.0;
    AssertFalse("nor one that was teleported", SqLinePassed(from, to, middle, ahead, 100.0, 160.0));
}

public void RenownTest_SqMoreFiles()
{
    char path[PLATFORM_MAX_PATH], check[PLATFORM_MAX_PATH + 32];
    for (int index = 0; index < sizeof(g_SqMoreModels); index++)
    {
        FormatEx(check, sizeof(check), "TF2 has %s", g_SqMoreModels[index]);
        AssertTrue(check, FileExists(g_SqMoreModels[index], true));
    }
    for (int index = 0; index < sizeof(g_SqMoreSounds); index++)
    {
        FormatEx(path, sizeof(path), "sound/%s", g_SqMoreSounds[index]);
        FormatEx(check, sizeof(check), "TF2 has %s", path);
        AssertTrue(check, FileExists(path, true));
    }
    char kinds[SQ_KIND_LIST_LENGTH];
    g_SqCvarKinds.GetDefault(kinds, sizeof(kinds));
    AssertEq("every kind may come by default", SqParseKinds(kinds), (1 << SQ_KIND_COUNT) - 1);
    for (int kind = SQ_KIND_MORE; kind < SQ_KIND_COUNT; kind++)
    {
        char value[16];
        g_SqCvarXp[kind].GetDefault(value, sizeof(value));
        int xp = StringToInt(value);
        FormatEx(check, sizeof(check), "%s pays between 100 and 300 XP", g_SqKindIds[kind]);
        AssertTrue(check, xp >= 100 && xp <= 300);
        AssertEq("its id reads back", SqKindFromId(g_SqKindIds[kind]), kind);
    }
}

// ---- The live check (sm_renown_test_sidequest) --------------------------------
//
// One step plays all 14 kinds, one after the other: each starts, has what it
// needs a second later, is won by what a merc would do, and leaves nothing.
// Then two of them are lost. The goals are small and the clocks short.

#define SQ_LIVE_MORE_LIMIT 130.0
#define SQ_LIVE_MORE_WAIT 12.0
#define SQ_LIVE_MORE_WON (SQ_KIND_COUNT - SQ_KIND_MORE)

// The kinds played again, to lose them.
int g_SqLiveLost[] = { SQ_KIND_BUSTER, SQ_KIND_LASTSTAND };

enum
{
    SqLiveMore_Start,
    SqLiveMore_Look,
    SqLiveMore_Play,
    SqLiveMore_Clean
};

int g_SqLiveMoreIndex;
int g_SqLiveMorePhase;
int g_SqLiveMoreFailedBefore;
float g_SqLiveMoreAt;
bool g_SqLiveMedicSeen;

void SetUpSqLiveMore()
{
    g_SqLiveMoreIndex = 0;
    g_SqLiveMorePhase = SqLiveMore_Start;
    g_SqLiveMoreFailedBefore = g_SqLiveFailed;
    for (int kind = SQ_KIND_MORE; kind < SQ_KIND_COUNT; kind++)
    {
        g_SqCvarSeconds[kind].IntValue = 20;
    }
    // The line is won when its clock runs out.
    g_SqCvarSeconds[SQ_KIND_LINE].IntValue = 5;
    g_SqCvarLineReady.IntValue = 1;
    g_SqCvarDefuseHold.IntValue = 1;
    g_SqCvarMedicRevive.IntValue = 1;
    g_SqCvarMedicHold.IntValue = 2;
    g_SqCvarGoldCount.IntValue = 1;
    g_SqCvarGoldPerMerc.IntValue = 0;
    g_SqCvarMagnetCount.IntValue = 1;
    g_SqCvarMagnetPerMerc.IntValue = 0;
    g_SqCvarCritsCount.IntValue = 1;
    g_SqCvarCritsPerMerc.IntValue = 0;
    g_SqCvarGroupCount.IntValue = 1;
    g_SqCvarGroupPerMerc.IntValue = 0;
}

// 1 every kind passed, -1 one failed, 0 not yet.
int CheckSqLiveMore(int merc, int robot)
{
    int total = SQ_LIVE_MORE_WON + sizeof(g_SqLiveLost);
    bool lose = g_SqLiveMoreIndex >= SQ_LIVE_MORE_WON;
    int kind = lose ? g_SqLiveLost[g_SqLiveMoreIndex - SQ_LIVE_MORE_WON] : SQ_KIND_MORE + g_SqLiveMoreIndex;
    char check[160];
    switch (g_SqLiveMorePhase)
    {
        case SqLiveMore_Start:
        {
            SqLiveReadyRobot(robot, kind);
            g_SqOutcome = 0;
            g_SqLiveMedicSeen = false;
            bool started = StartSideQuest(kind);
            FormatEx(check, sizeof(check), "%s: it starts (%s)", g_SqKindIds[kind], started ? g_SqGoalText : "no");
            NoteSqLive(check, started);
            g_SqLiveMoreAt = GetGameTime();
            g_SqLiveMorePhase = started ? SqLiveMore_Look : SqLiveMore_Clean;
        }
        case SqLiveMore_Look:
        {
            FormatEx(check, sizeof(check), "%s: a second later it runs with all it needs", g_SqKindIds[kind]);
            NoteSqLive(check, g_SqKind == kind && SqLiveMoreStands(kind, merc));
            g_SqLiveMorePhase = SqLiveMore_Play;
            SqLiveMorePlay(kind, lose, merc, robot);
        }
        case SqLiveMore_Play:
        {
            if (g_SqOutcome == 0 && GetGameTime() - g_SqLiveMoreAt < SQ_LIVE_MORE_WAIT)
            {
                SqLiveMorePlay(kind, lose, merc, robot);
                return 0;
            }
            bool passed = lose ? g_SqOutcome < 0 : g_SqOutcome > 0;
            passed = passed && (kind != SQ_KIND_MEDIC || g_SqLiveMedicSeen);
            FormatEx(check, sizeof(check), "%s: %s", g_SqKindIds[kind], lose ? "failed when its friend goes down" : "done");
            NoteSqLive(check, passed);
            CancelSideQuest("the live check moved on");
            g_SqLiveMorePhase = SqLiveMore_Clean;
        }
        case SqLiveMore_Clean:
        {
            FormatEx(check, sizeof(check), "%s: nothing of it stays", g_SqKindIds[kind]);
            NoteSqLive(check, SqLiveMoreClean(merc, robot));
            g_SqLiveMorePhase = SqLiveMore_Start;
            g_SqLiveMoreIndex++;
            if (g_SqLiveMoreIndex >= total)
            {
                return g_SqLiveFailed == g_SqLiveMoreFailedBefore ? 1 : -1;
            }
        }
    }
    return 0;
}

// The stand-in robot as the kind needs it: a Sniper or a Heavy, on open
// ground away from the hatch.
void SqLiveReadyRobot(int robot, int kind)
{
    if (robot <= 0)
    {
        return;
    }
    TFClassType cls = kind == SQ_KIND_SNIPER ? TFClass_Sniper : TFClass_Heavy;
    if (TF2_GetPlayerClass(robot) != cls)
    {
        TF2_SetPlayerClass(robot, cls);
        TF2_RespawnPlayer(robot);
    }
    float spot[3];
    for (int attempt = 0; attempt < 20; attempt++)
    {
        if (SqFindSpot(spot))
        {
            TeleportEntity(robot, spot, NULL_VECTOR, NULL_VECTOR);
            if (!SqIsNearHatch(robot, SQ_GIANT_FROM_HATCH * 2.0))
            {
                return;
            }
        }
    }
}

int SqLiveThings()
{
    int count = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "prop_dynamic*")) != -1)
    {
        char name[64];
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        count += StrEqual(name, "renown_sidequest_thing") ? 1 : 0;
    }
    return count;
}

bool SqLiveMoreStands(int kind, int merc)
{
    switch (kind)
    {
        case SQ_KIND_DEFUSE, SQ_KIND_MEDIC, SQ_KIND_SUPPLY: return g_SqZoneActive && SqLiveThings() == 1;
        case SQ_KIND_NEST: return SqThing(g_SqTargetRef) != -1 && g_SqTargetBar != 0;
        case SQ_KIND_TANK:
        {
            int tank = SqThing(g_SqTargetRef);
            if (tank == -1)
            {
                return false;
            }
            float origin[3];
            SqThingOrigin(tank, origin);
            float drove = GetVectorDistance(origin, g_SqRoute[0]);
            PrintToServer("%s sidequest live: the Tank drove %.0f of %.0f units, %d props", RENOWN_TEST_TAG, drove, g_SqRouteLength, SqLiveThings());
            return g_SqTargetBar != 0 && SqLiveThings() == 4 && drove > 10.0;
        }
        case SQ_KIND_SNIPER:
        {
            int foe = SqFoe();
            PrintToServer("%s sidequest live: the Sniper has %d health, most %d", RENOWN_TEST_TAG, foe != 0 ? GetClientHealth(foe) : 0, g_SqFoeMost);
            return foe != 0 && GetClientHealth(foe) >= g_SqCvarSniperHealth.IntValue;
        }
        case SQ_KIND_GOLD: return g_SqPickupCount >= g_SqGoal;
        case SQ_KIND_LINE: return g_SqLineHalf > 0.0 && g_SqRouteCount >= 2;
        case SQ_KIND_GIANT: return SqFoe() != 0 && SqIsGiant(SqFoe());
        case SQ_KIND_BUSTER: return SqFoe() != 0 && SqFriendStands() && GetClientTeam(SqFriend()) == SqMercTeam();
        case SQ_KIND_CRITS: return merc > 0 && TF2_IsPlayerInCondition(merc, SQ_CRITS);
        case SQ_KIND_LASTSTAND: return merc > 0 && g_SqMarkedUserId == GetClientUserId(merc);
    }
    return g_SqGoal == 1;
}

// What a merc would do to win it, or what loses it.
void SqLiveMorePlay(int kind, bool lose, int merc, int robot)
{
    if (merc <= 0 || !IsPlayerAlive(merc))
    {
        return;
    }
    float origin[3];
    if (lose)
    {
        if (kind == SQ_KIND_LASTSTAND)
        {
            SqLiveKill(merc, robot);
        }
        else if (SqFoe() != 0 && SqFriendStands())
        {
            GetClientAbsOrigin(SqFriend(), origin);
            origin[0] += 60.0;
            TeleportEntity(SqFoe(), origin, NULL_VECTOR, NULL_VECTOR);
        }
        return;
    }
    switch (kind)
    {
        case SQ_KIND_DEFUSE, SQ_KIND_MEDIC:
        {
            g_SqLiveMedicSeen = g_SqLiveMedicSeen || (g_SqMedicUp && SqFriendStands());
            if (kind == SQ_KIND_DEFUSE && robot > 0 && SqInZone(robot))
            {
                // It planted the bomb where it stands, and holds the mercs up.
                SqLiveDown(robot, merc);
            }
            SqLiveMoveIntoZone(merc);
        }
        case SQ_KIND_NEST, SQ_KIND_TANK:
        {
            int target = SqThing(g_SqTargetRef);
            if (target != -1)
            {
                // Through the hooks, as a real shot.
                SDKHooks_TakeDamage(target, merc, merc, 100000.0, DMG_BULLET, -1, NULL_VECTOR, NULL_VECTOR, false);
            }
        }
        case SQ_KIND_SNIPER, SQ_KIND_GIANT, SQ_KIND_BUSTER: SqLiveDown(SqFoe(), merc);
        case SQ_KIND_SUPPLY:
        {
            if (SqCarrier() == merc)
            {
                SqLiveMoveIntoZone(merc);
            }
            else
            {
                TeleportEntity(merc, g_SqCaseSpot, NULL_VECTOR, NULL_VECTOR);
            }
        }
        case SQ_KIND_GOLD, SQ_KIND_MAGNET:
        {
            int prop = g_SqPickupCount > 0 ? SqThing(g_SqPickups[0]) : -1;
            if (prop != -1)
            {
                SqThingOrigin(prop, origin);
                TeleportEntity(merc, origin, NULL_VECTOR, NULL_VECTOR);
            }
            else if (kind == SQ_KIND_MAGNET && g_SqPickupCount == 0)
            {
                SqLiveDown(robot, merc);
            }
        }
        case SQ_KIND_CRITS, SQ_KIND_NOSHOP, SQ_KIND_LASTSTAND: SqLiveDown(robot, merc);
    }
}

// The merc destroys this robot, without the Uber a robot has in its spawn.
void SqLiveDown(int robot, int merc)
{
    if (robot <= 0 || !IsClientInGame(robot) || !IsPlayerAlive(robot))
    {
        return;
    }
    TF2_RemoveCondition(robot, TFCond_Ubercharged);
    TF2_RemoveCondition(robot, TFCond_UberchargedHidden);
    TF2_RemoveCondition(robot, TFCond_UberchargedCanteen);
    SqLiveKill(robot, merc);
}

bool SqLiveMoreClean(int merc, int robot)
{
    bool crits = merc > 0 && TF2_IsPlayerInCondition(merc, SQ_CRITS);
    bool giant = robot > 0 && SqIsGiant(robot);
    if (SqLiveThings() == 0 && SqFriend() == 0 && !g_SqZoneActive && g_SqKind == SQ_KIND_NONE && g_SqBusterUserId == 0 && !crits && !giant)
    {
        return true;
    }
    PrintToServer("%s sidequest live: left behind: %d props, friend %d, zone %d, kind %d, buster %d, crits %d, giant %d", RENOWN_TEST_TAG, SqLiveThings(), SqFriend(), g_SqZoneActive, g_SqKind, g_SqBusterUserId, crits, giant);
    return false;
}
