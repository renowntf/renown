#if defined _RENOWN_SEASONAL_MODELS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SEASONAL_MODELS_TESTS_INCLUDED

// Checks of seasonal_models.inc, run with the weapon look suites
// (RunRenownWeaponLooksTests) in a test build only.

#include <testing>

void RunRenownHolidayLookTests()
{
    RunRenownTestSuite("holiday look dates", RenownTest_HolidayLookDates);
    RunRenownTestSuite("holiday look targets", RenownTest_HolidayLookTargets);
    RunRenownTestSuite("holiday models are stock TF2", RenownTest_HolidayLookModels);
    RunRenownTestSuite("holiday bomb and cash are looks only", RenownTest_HolidayLookOnly);
}

public void RenownTest_HolidayLookDates()
{
    AssertEq("auto, Smissmas", RenownHolidayLookDecision("auto", true, "winter", 12, 25), HolidayLook_Christmas);
    AssertEq("auto, API halloween", RenownHolidayLookDecision("auto", false, "halloween", 6, 1), HolidayLook_Halloween);
    AssertEq("auto, API foundry, even in October", RenownHolidayLookDecision("auto", false, "foundry", 10, 31), HolidayLook_None);
    AssertEq("auto, no API, 1 October", RenownHolidayLookDecision("auto", false, "", 10, 1), HolidayLook_Halloween);
    AssertEq("auto, no API, 7 November", RenownHolidayLookDecision("auto", false, "", 11, 7), HolidayLook_Halloween);
    AssertEq("auto, no API, 8 November", RenownHolidayLookDecision("auto", false, "", 11, 8), HolidayLook_None);
    AssertEq("auto, no API, 30 September", RenownHolidayLookDecision("auto", false, "", 9, 30), HolidayLook_None);
    AssertEq("auto, 1 April", RenownHolidayLookDecision("auto", false, "", 4, 1), HolidayLook_AprilFools);
    AssertEq("auto, 8 April, with the API", RenownHolidayLookDecision("auto", false, "summer", 4, 8), HolidayLook_AprilFools);
    AssertEq("auto, 9 April", RenownHolidayLookDecision("auto", false, "", 4, 9), HolidayLook_None);
    AssertEq("auto, 31 March", RenownHolidayLookDecision("auto", false, "", 3, 31), HolidayLook_None);
    AssertEq("Smissmas beats Halloween", RenownHolidayLookDecision("auto", true, "", 10, 31), HolidayLook_Christmas);
    AssertEq("Smissmas beats April Fools", RenownHolidayLookDecision("auto", true, "", 4, 1), HolidayLook_Christmas);
    AssertEq("Halloween beats April Fools", RenownHolidayLookDecision("auto", false, "halloween", 4, 1), HolidayLook_Halloween);
    AssertEq("off beats Smissmas", RenownHolidayLookDecision("off", true, "winter", 12, 25), HolidayLook_None);
    AssertEq("christmas forced", RenownHolidayLookDecision("christmas", false, "", 6, 1), HolidayLook_Christmas);
    AssertEq("halloween forced in Smissmas", RenownHolidayLookDecision("halloween", true, "winter", 12, 25), HolidayLook_Halloween);
    AssertEq("aprilfools forced", RenownHolidayLookDecision("AprilFools", false, "", 6, 1), HolidayLook_AprilFools);
    AssertEq("an unknown mode is auto", RenownHolidayLookDecision("maybe", true, "", 6, 1), HolidayLook_Christmas);
    AssertTrue("renown_seasonal_models exists", g_CvarRenownHolidayLooks != null);
    char value[16];
    g_CvarRenownHolidayLooks.GetDefault(value, sizeof(value));
    AssertStrEq("renown_seasonal_models defaults to auto", value, "auto");
    AssertTrue("sm_renown_seasonal exists", CommandExists("sm_renown_seasonal"));
}

public void RenownTest_HolidayLookTargets()
{
    AssertTrue("the map's bomb", IsRenownHolidayBomb(false, false, ""));
    AssertTrue("AOT's intel the robots carry", IsRenownHolidayBomb(false, false, "intel_blue"));
    AssertFalse("not a Renown marker", IsRenownHolidayBomb(true, false, ""));
    AssertFalse("not a hidden flag", IsRenownHolidayBomb(false, true, ""));
    AssertFalse("not AOT's marker", IsRenownHolidayBomb(false, false, RENOWN_AOT_MARKER_NAME));
    AssertTrue("cash dropped from a robot", ShouldRenownDressHolidayCash(HolidayLook_Halloween, false));
    AssertFalse("not cash TF2 already paid out", ShouldRenownDressHolidayCash(HolidayLook_Halloween, true));
    AssertFalse("not with the look off", ShouldRenownDressHolidayCash(HolidayLook_None, false));
}

public void RenownTest_HolidayLookModels()
{
    AssertEq("no bomb model for off", strlen(g_RenownHolidayBombModels[HolidayLook_None]), 0);
    AssertEq("no cash for off", g_RenownHolidayCashCount[HolidayLook_None], 0);
    AssertEq("four birthday gibs for Smissmas", g_RenownHolidayCashCount[HolidayLook_Christmas], 4);
    for (int look = HolidayLook_Christmas; look < RENOWN_HOLIDAY_LOOKS; look++)
    {
        AssertTrue(g_RenownHolidayBombModels[look], FileExists(g_RenownHolidayBombModels[look], true));
        AssertTrue("each look has cash", g_RenownHolidayCashCount[look] > 0);
        int last = g_RenownHolidayCashFirst[look] + g_RenownHolidayCashCount[look];
        AssertTrue("its cash is in the list", last <= sizeof(g_RenownHolidayCashModels));
    }
    for (int index = 0; index < sizeof(g_RenownHolidayCashModels); index++)
    {
        AssertTrue(g_RenownHolidayCashModels[index], FileExists(g_RenownHolidayCashModels[index], true));
    }
}

bool RenownHolidayBoundsKept(int entity, const float mins[3], const float maxs[3])
{
    float nowMins[3], nowMaxs[3];
    GetEntPropVector(entity, Prop_Send, "m_vecMins", nowMins);
    GetEntPropVector(entity, Prop_Send, "m_vecMaxs", nowMaxs);
    return GetVectorDistance(mins, nowMins) < 0.01 && GetVectorDistance(maxs, nowMaxs) < 0.01;
}

// On the test map's own bomb when it has one, then put back as it was.
public void RenownTest_HolidayLookOnly()
{
    int flag = -1;
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1 && IsRenownRobotMarker(flag))
    {
    }
    bool made = flag == -1;
    if (made)
    {
        flag = CreateEntityByName("item_teamflag");
        DispatchSpawn(flag);
    }
    AssertTrue("a bomb to dress", flag > MaxClients);
    if (flag <= MaxClients)
    {
        return;
    }
    char before[PLATFORM_MAX_PATH], after[PLATFORM_MAX_PATH];
    float mins[3], maxs[3];
    GetEntPropString(flag, Prop_Data, "m_ModelName", before, sizeof(before));
    GetEntPropVector(flag, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(flag, Prop_Send, "m_vecMaxs", maxs);

    DressRenownHolidayBomb(flag, HolidayLook_Halloween);
    AssertEq("the bomb is sent as a jack-o'-lantern", GetEntProp(flag, Prop_Send, "m_nModelIndex"), PrecacheModel(g_RenownHolidayBombModels[HolidayLook_Halloween], true));
    AssertTrue("drawn 3 times its size", FloatAbs(GetEntPropFloat(flag, Prop_Send, "m_flModelScale") - RENOWN_HOLIDAY_BOMB_SCALE) < 0.01);
    GetEntPropString(flag, Prop_Data, "m_ModelName", after, sizeof(after));
    AssertStrEq("the server keeps the stock model", after, before);
    AssertTrue("and its pickup box", RenownHolidayBoundsKept(flag, mins, maxs));

    DressRenownHolidayBomb(flag, HolidayLook_Christmas);
    AssertEq("a new look replaces it", GetEntProp(flag, Prop_Send, "m_nModelIndex"), PrecacheModel(g_RenownHolidayBombModels[HolidayLook_Christmas], true));
    DressRenownHolidayBomb(flag, HolidayLook_None);
    AssertEq("off sends the stock model again", GetEntProp(flag, Prop_Send, "m_nModelIndex"), PrecacheModel(before, true));
    AssertTrue("at its own size", FloatAbs(GetEntPropFloat(flag, Prop_Send, "m_flModelScale") - 1.0) < 0.01);
    if (made)
    {
        RemoveEntity(flag);
    }
    else if (IsRenownMvmRuntime() && IsRenownHolidayBombEntity(flag))
    {
        DressRenownHolidayBomb(flag, GetRenownHolidayLook());
    }

    int pack = CreateEntityByName("item_currencypack_small");
    AssertTrue("a cash pack", pack > MaxClients);
    if (pack <= MaxClients)
    {
        return;
    }
    DispatchSpawn(pack);
    GetEntPropString(pack, Prop_Data, "m_ModelName", before, sizeof(before));
    GetEntPropVector(pack, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(pack, Prop_Send, "m_vecMaxs", maxs);
    DressRenownHolidayCash(pack, HolidayLook_Christmas);
    int sent = GetEntProp(pack, Prop_Send, "m_nModelIndex");
    bool gib = false;
    for (int index = 0; index < 4; index++)
    {
        gib = gib || sent == PrecacheModel(g_RenownHolidayCashModels[index], true);
    }
    AssertTrue("the cash is sent as a birthday gib", gib);
    GetEntPropString(pack, Prop_Data, "m_ModelName", after, sizeof(after));
    AssertStrEq("the server keeps the stock cash model", after, before);
    AssertTrue("and its pickup box", RenownHolidayBoundsKept(pack, mins, maxs));
    DressRenownHolidayCash(pack, HolidayLook_AprilFools);
    AssertEq("April Fools cash is a watermelon", GetEntProp(pack, Prop_Send, "m_nModelIndex"), PrecacheModel(g_RenownHolidayCashModels[5], true));
    RemoveEntity(pack);
}
