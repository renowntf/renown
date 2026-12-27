#if defined _RENOWN_EXPEDITION_BOOSTS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXPEDITION_BOOSTS_TESTS_INCLUDED

// Expedition boosts (expedition_boosts.inc, #187): unit tests. Test build only.
// Run from RenownTest_ExpCash (exp_roster_tests.inc).

#if defined RENOWN_TESTS
void RunRenownBoostTests()
{
    AssertTrue("boosts: an Expedition", RenownBoostsWanted(true, false, true));
    AssertFalse("boosts: not in another mode", RenownBoostsWanted(false, false, true));
    AssertFalse("boosts: not in a Gauntlet", RenownBoostsWanted(true, true, true));
    AssertFalse("boosts: not when switched off", RenownBoostsWanted(true, false, false));
    AssertTrue("boosts: a Gauntlet keeps its endless ammo", RenownBoostAmmoWanted(true, true, false));
    AssertFalse("boosts: the switch turns endless ammo off", RenownBoostAmmoWanted(true, false, false));
    AssertFalse("boosts: endless ammo has its own switch", RenownBoostAmmoWanted(false, false, true));

    AssertTrue("boosts: 1.25 times as fast is 0.8 of the time", RenownExpNear(RenownBoostTimeValue(1.25), 0.8));
    AssertTrue("boosts: stock speed needs nothing", RenownExpNear(RenownBoostTimeValue(1.0), 0.0));
    AssertEq("boosts: a Soldier's extra health", RenownBoostExtraHealth(200, 1.25), 50);
    AssertEq("boosts: a Heavy's extra health", RenownBoostExtraHealth(300, 1.25), 75);
    AssertEq("boosts: no extra health at 1", RenownBoostExtraHealth(300, 1.0), 0);
    float bank = 0.0;
    int healed = 0;
    for (int tick = 0; tick < 4; tick++)
    {
        healed += RenownBoostRegenStep(bank, 5.0, 0.25);
    }
    AssertEq("boosts: 5 health a second in four ticks", healed, 5);
    AssertEq("boosts: an Engineer's metal", GetRenownStockAmmo(view_as<int>(TFClass_Engineer), RENOWN_AMMO_METAL), 200);
    AssertEq("boosts: no metal for a Scout", GetRenownStockAmmo(view_as<int>(TFClass_Scout), RENOWN_AMMO_METAL), 0);
    AssertEq("boosts: the Sandman's ball is not ammo", GetRenownStockAmmo(view_as<int>(TFClass_Scout), RENOWN_AMMO_METAL + 1), 0);

    RunRenownBoostMercTest();
}

// A stand-in Soldier: the boosts go on, live next to Fast Hands, and leave
// nothing behind.
void RunRenownBoostMercTest()
{
    RenownMode savedMode = g_Mode;
    char savedObjective[16];
    GetConVarString(g_CvarObjective, savedObjective, sizeof(savedObjective));
    int savedBits = g_RenownModifierBits;
    int merc = CreateRenownExpTestMerc("B1");
    AssertTrue("boosts: a stand-in merc", merc > 0);
    if (merc <= 0)
    {
        return;
    }
    g_Mode = Mode_Expedition;
    SetConVarString(g_CvarObjective, "none");
    g_RenownModifierBits = 0;
    bool wanted = IsRenownBoostRun() && IsRenownBoostMerc(merc);

    // Special ammo stays as it was: index 4 the ball, 5 Jarate.
    SetEntProp(merc, Prop_Send, "m_iAmmo", 1, 4, RENOWN_AMMO_PRIMARY);
    SetEntProp(merc, Prop_Send, "m_iAmmo", 0, 4, RENOWN_AMMO_METAL + 1);
    SetEntProp(merc, Prop_Send, "m_iAmmo", 0, 4, RENOWN_AMMO_METAL + 2);
    KeepRenownMercAmmo(merc);
    int rockets = GetEntProp(merc, Prop_Send, "m_iAmmo", 4, RENOWN_AMMO_PRIMARY);
    int special = GetEntProp(merc, Prop_Send, "m_iAmmo", 4, RENOWN_AMMO_METAL + 1) + GetEntProp(merc, Prop_Send, "m_iAmmo", 4, RENOWN_AMMO_METAL + 2);

    ApplyRenownBoosts(merc);
    bool boosted = g_RenownBoosted[merc];
    float regen = GetRenownBoostRegen();
    g_RenownModifierBits = 1 << view_as<int>(Modifier_Bloodlust);
    float bloodlust = GetRenownBoostRegen();
    g_RenownModifierBits = savedBits;

#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        float expected = RenownBoostTimeValue(g_CvarExpBoostReload.FloatValue);
        AssertTrue("boosts: reload on the merc", RenownExpNear(GetRenownBoostTestValue(merc, g_RenownBoostAttributes[Boost_Reload]), expected));
        AssertTrue("boosts: fire rate on the merc", RenownExpNear(GetRenownBoostTestValue(merc, g_RenownBoostAttributes[Boost_Fire]), RenownBoostTimeValue(g_CvarExpBoostFire.FloatValue)));
        AssertEq("boosts: max health on the merc", RoundToNearest(GetRenownBoostTestValue(merc, g_RenownBoostAttributes[Boost_Health])), RenownBoostExtraHealth(200, g_CvarExpBoostHealth.FloatValue));

        g_RenownFastHandsApplied[merc] = false;
        ApplyRenownFastHands(merc);
        AssertTrue("boosts: Fast Hands sits next to them", RenownExpNear(GetRenownBoostTestValue(merc, RENOWN_ATTRIBUTE_RELOAD_TIME), RENOWN_FAST_HANDS_RELOAD));
        ClearRenownFastHands(merc);
        AssertTrue("boosts: stay when Fast Hands ends", RenownExpNear(GetRenownBoostTestValue(merc, g_RenownBoostAttributes[Boost_Reload]), expected));
        ApplyRenownFastHands(merc);
        AssertEq("boosts: none left once cleared", ClearRenownBoostClient(merc), 0);
        AssertTrue("boosts: Fast Hands stays when they end", RenownExpNear(GetRenownBoostTestValue(merc, RENOWN_ATTRIBUTE_RELOAD_TIME), RENOWN_FAST_HANDS_RELOAD));
        ClearRenownFastHands(merc);
    }
#endif
    ApplyRenownBoosts(merc);
    g_Mode = Mode_Rift;
    TickRenownExpeditionBoosts();
    bool leftOver = g_RenownBoosted[merc];

    SetConVarString(g_CvarObjective, savedObjective);
    g_RenownModifierBits = savedBits;
    g_Mode = savedMode;
    if (IsClientInGame(merc))
    {
        // Gone at once: later suites in this frame count the mercs on RED.
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }

    AssertTrue("boosts: a merc in an Expedition is boosted", wanted && boosted);
    AssertTrue("boosts: rockets filled up", rockets > 1);
    AssertEq("boosts: special ammo left alone", special, 0);
    AssertTrue("boosts: regen on", regen > 0.0);
    AssertTrue("boosts: Bloodlust turns regen off", RenownExpNear(bloodlust, 0.0));
    AssertFalse("boosts: off in another mode", leftOver);
}

#if defined _tf2attributes_included
float GetRenownBoostTestValue(int client, int attribute)
{
    Address current = TF2Attrib_GetByDefIndex(client, attribute);
    return current != Address_Null ? TF2Attrib_GetValue(current) : 0.0;
}
#endif
#endif
