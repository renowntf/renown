#if defined _RENOWN_PLAYLIST_PLAY_MODIFIERS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_PLAY_MODIFIERS_TESTS_INCLUDED

// Unit tests: Randomizer (#195), Grappling Hooks, Mannpower and Odd Jobs
// (#196). Included from playlist_modifiers_tests.inc.

// What RenownTest_RandomizerMerc checks of the item jobs and the website's
// loadout, in the order it happens.
enum
{
    RandomizerJob_Own,
    RandomizerJob_Rolled,
    RandomizerJob_Replaced,
    RandomizerJob_Unsent,
    RandomizerJob_UnsentOff,
    RandomizerJob_Back,
    RandomizerJob_New,
    RandomizerJob_Due,
    RandomizerJob_Sapper,
    RandomizerJob_Count
};

char g_RandomizerJobChecks[][] =
{
    "before: his own weapons are read and may go to the website",
    "a rolled Jarate counts its item job",
    "the weapon it replaced counts no more",
    "a rolled set does not go to the website",
    "nor right after Randomizer is switched off",
    "off: his own weapons are read again",
    "off: no rolled weapon is left in his hands",
    "off: his own set may go to the website",
    "a Spy's sapper is his in Randomizer",
};

void RunRenownPlayModifierTests()
{
    RunRenownTestSuite("randomizer weapons", RenownTest_RandomizerWeapons);
    RunRenownTestSuite("randomizer refund", RenownTest_RandomizerRefund);
    RunRenownTestSuite("randomizer on a merc", RenownTest_RandomizerMerc);
    RunRenownTestSuite("grappling hooks", RenownTest_Grapple);
    RunRenownTestSuite("mannpower", RenownTest_Mannpower);
    RunRenownTestSuite("odd jobs", RenownTest_OddJobs);
}

public void RenownTest_RandomizerWeapons()
{
    RenownRandomizerWeapon weapon;
    int broken = 0;
    int foreign = 0;
    for (int row = 0; row < sizeof(g_RenownRandomizerWeapons); row++)
    {
        ReadRenownRandomizerWeapon(row, weapon);
        if (weapon.classIndex < 1 || weapon.classIndex > view_as<int>(TFClass_Engineer) || weapon.slot < 0 || weapon.slot >= RENOWN_RANDOMIZER_SLOTS || StrContains(weapon.classname, "tf_weapon_") != 0 || weapon.name[0] == '\0')
        {
            broken++;
            PrintToServer("%s randomizer row %d does not read", RENOWN_TEST_TAG, row);
            continue;
        }
#if defined __tf_econ_data_included
        if (GetFeatureStatus(FeatureType_Native, "TF2Econ_GetItemLoadoutSlot") == FeatureStatus_Available && TF2Econ_GetItemLoadoutSlot(weapon.defindex, view_as<TFClassType>(weapon.classIndex)) == -1)
        {
            foreign++;
            PrintToServer("%s randomizer: %s (%d) is not for class %d", RENOWN_TEST_TAG, weapon.name, weapon.defindex, weapon.classIndex);
        }
#endif
    }
    AssertEq("every row reads", broken, 0);
    AssertEq("every weapon is one its class can equip", foreign, 0);

    int empty = 0;
    for (int classIndex = 1; classIndex <= view_as<int>(TFClass_Engineer); classIndex++)
    {
        for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
        {
            empty += PickRenownRandomizerWeapon(classIndex, slot) == -1 ? 1 : 0;
        }
    }
    AssertEq("only the Spy's sapper stays his own", empty, 1);
    AssertEq("a Spy keeps his sapper", PickRenownRandomizerWeapon(view_as<int>(TFClass_Spy), 1), -1);
    AssertTrue("a shield is worn", IsRenownWornWeapon(131));
    AssertFalse("a shotgun is not", IsRenownWornWeapon(9));

    TFClassType saved = g_RandomizerClass[0];
    g_RandomizerClass[0] = TFClass_Unknown;
    bool repeated = false;
    bool valid = true;
    for (int roll = 0; roll < 60; roll++)
    {
        TFClassType last = g_RandomizerClass[0];
        RollRenownRandomizer(0);
        repeated = repeated || g_RandomizerClass[0] == last;
        valid = valid && g_RandomizerClass[0] >= TFClass_Scout && g_RandomizerClass[0] <= TFClass_Engineer;
    }
    g_RandomizerClass[0] = saved;
    AssertFalse("never the same class twice in a row", repeated);
    AssertTrue("always a class", valid);
}

public void RenownTest_RandomizerRefund()
{
    AssertTrue("the refund script fits", strlen(RENOWN_RANDOMIZER_RESPEC) < 128);
    AssertEq("what TF2 gave back stays", RenownRandomizerRefund(100, 400, 500), 500);
    AssertEq("TF2 gave nothing back: what he spent", RenownRandomizerRefund(100, 400, 100), 500);
    AssertEq("nothing spent, nothing back", RenownRandomizerRefund(100, 0, 100), 100);
    AssertEq("never over TF2's cap", RenownRandomizerRefund(29000, 4000, 29000), RENOWN_MAX_CREDITS);

    int spent = g_RandomizerSpent[0];
    int atClear = g_RandomizerSpentAtClear[0];
    int bits = g_RenownModifierBits;
    g_RenownModifierBits = 1 << view_as<int>(Modifier_Randomizer);
    ForgetRenownRandomizerSpend(0);
    KeyValues bought = CreateRenownTestPurchase(0);
    KeyValues canteen = CreateRenownTestPurchase(RENOWN_CANTEEN_SLOT);
    NoteRenownRandomizerSpend(0, bought, 400);
    NoteRenownRandomizerSpend(0, canteen, 75);
    int afterBuying = g_RandomizerSpent[0];
    NoteRenownRandomizerSpend(0, bought, -100);
    int afterSelling = g_RandomizerSpent[0];
    g_RenownModifierBits = 0;
    NoteRenownRandomizerSpend(0, bought, 900);
    int whileOff = g_RandomizerSpent[0];
    delete bought;
    delete canteen;
    g_RenownModifierBits = bits;
    g_RandomizerSpent[0] = spent;
    g_RandomizerSpentAtClear[0] = atClear;
    AssertEq("an upgrade counts, a canteen does not", afterBuying, 400);
    AssertEq("an upgrade sold back comes off", afterSelling, 300);
    AssertEq("off: nothing counts", whileOff, 300);
}

KeyValues CreateRenownTestPurchase(int itemSlot)
{
    KeyValues kv = new KeyValues("MVM_Upgrade");
    kv.JumpToKey("Upgrade", true);
    kv.SetNum("itemslot", itemSlot);
    kv.SetNum("Upgrade", 1);
    kv.SetNum("count", 1);
    kv.Rewind();
    return kv;
}

int CreateRenownPlayTestMerc(const char[] name, TFClassType playing)
{
    int merc = CreateFakeClient(name);
    if (merc > 0)
    {
        ChangeClientTeam(merc, RenownMercTeam());
        TF2_SetPlayerClass(merc, playing);
        TF2_RespawnPlayer(merc);
        ForgetRenownPlayClient(merc);
    }
    return merc;
}

public void RenownTest_RandomizerMerc()
{
    int savedBits = g_RenownModifierBits;
    int merc = CreateRenownPlayTestMerc("Renown Test Merc Dice", TFClass_Soldier);
    bool ready = merc > 0 && IsRenownRobotMerc(merc) && IsPlayerAlive(merc);
    int rolled = 0;
    int held = 0;
    int sheens = 0;
    bool jobs[RandomizerJob_Count];
    if (ready)
    {
        g_RenownModifierBits = 1 << view_as<int>(Modifier_Randomizer);
        RollRenownRandomizer(merc);
        // The class he already is, so the test needs no second spawn.
        g_RandomizerClass[merc] = TF2_GetPlayerClass(merc);
        RenownRandomizerWeapon weapon;
        for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
        {
            g_RandomizerRow[merc][slot] = PickRenownRandomizerWeapon(view_as<int>(g_RandomizerClass[merc]), slot);
        }
        // Sheen 4 on every weapon, no gold (#876).
        int gold[1];
        SetRenownWeaponLooks(merc, 4, 0, gold, 0);
        ApplyRenownRandomizer(merc);
        for (int slot = 0; slot < RENOWN_RANDOMIZER_SLOTS; slot++)
        {
            if (g_RandomizerRow[merc][slot] < 0)
            {
                continue;
            }
            rolled++;
            ReadRenownRandomizerWeapon(g_RandomizerRow[merc][slot], weapon);
            int entity = GetPlayerWeaponSlot(merc, slot);
            held += entity > MaxClients && GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex") == weapon.defindex ? 1 : 0;
            sheens += IsRenownWeaponLookAttribute(entity, RENOWN_TF_ATTR_SHEEN) ? 1 : 0;
        }
        ResetRenownWeaponLooks(merc);
        g_RenownModifierBits = 0;
        ClearRenownRandomizer(merc);
        CheckRenownRandomizerJobs(merc, jobs);
    }
    g_RenownModifierBits = savedBits;
    KickRenownModifierTestClient(merc);
    AssertTrue("a merc stand-in spawned", ready);
    AssertTrue("weapons were rolled", rolled > 0);
    AssertEq("he holds each rolled weapon", held, rolled);
#if defined _tf2attributes_included
    // The sheen needs tf2attributes, which a test server may not run.
    if (GetFeatureStatus(FeatureType_Native, "TF2Attrib_GetSOCAttribs") == FeatureStatus_Available && g_CvarRenownWeaponLooks.BoolValue)
    {
        AssertEq("each rolled weapon wears his sheen", sheens, rolled);
    }
#endif
    for (int check = 0; check < RandomizerJob_Count; check++)
    {
        AssertTrue(g_RandomizerJobChecks[check], jobs[check]);
    }
}

// Uses the stand-in as a Sniper and then as a Spy (#676). The modifiers are
// off at the start and at the end.
void CheckRenownRandomizerJobs(int merc, bool jobs[RandomizerJob_Count])
{
    int userId = GetClientUserId(merc);
    int sniper = view_as<int>(TFClass_Sniper);
    int jarate = GetRenownWeaponItem(58);
    int now = GetTime();
    SpawnRenownRandomizerTestMerc(merc, TFClass_Sniper);
    Frame_RenownTfLoadout(userId);
    // 16 is the stock SMG, the weapon Jarate takes the place of.
    jobs[RandomizerJob_Own] = HasRenownTestLoadoutItem(merc, 16) && FindRenownWeaponItem(merc, jarate) == -1 && IsRenownTfLoadoutDue(merc, sniper, now);

    GiveRenownTestRoll(merc, TFClass_Sniper, 58, 3);
    int kukri = GetPlayerWeaponSlot(merc, 2);
    int rolledKukri = kukri > MaxClients ? EntIndexToEntRef(kukri) : INVALID_ENT_REFERENCE;
    jobs[RandomizerJob_Rolled] = FindRenownWeaponItem(merc, jarate) == 58;
    jobs[RandomizerJob_Replaced] = !HasRenownTestLoadoutItem(merc, 16);
    jobs[RandomizerJob_Unsent] = !IsRenownTfLoadoutDue(merc, sniper, now);

    // Switched off in the middle of a map: TF2 hands his own weapons back at
    // once, and they are read a frame later.
    g_RenownModifierBits = 0;
    bool unsent = !IsRenownTfLoadoutDue(merc, sniper, now);
    ClearRenownRandomizer(merc);
    jobs[RandomizerJob_UnsentOff] = unsent && !IsRenownTfLoadoutDue(merc, sniper, now);
    Frame_RenownTfLoadout(userId);
    kukri = GetPlayerWeaponSlot(merc, 2);
    jobs[RandomizerJob_Back] = HasRenownTestLoadoutItem(merc, 16) && FindRenownWeaponItem(merc, jarate) == -1;
    jobs[RandomizerJob_New] = kukri > MaxClients && EntIndexToEntRef(kukri) != rolledKukri;
    jobs[RandomizerJob_Due] = IsRenownTfLoadoutDue(merc, sniper, now);

    // Nothing is read for the Spy before his roll.
    SpawnRenownRandomizerTestMerc(merc, TFClass_Spy);
    GiveRenownTestRoll(merc, TFClass_Spy, -1, 4);
    jobs[RandomizerJob_Sapper] = HasRenownWeaponSapper(merc);
    g_RenownModifierBits = 0;
    ClearRenownRandomizer(merc);
    ResetRenownTfLoadoutClient(merc);
}

void SpawnRenownRandomizerTestMerc(int merc, TFClassType playing)
{
    TF2_SetPlayerClass(merc, playing);
    TF2_RespawnPlayer(merc);
    ForgetRenownPlayClient(merc);
    ResetRenownTfLoadoutClient(merc);
}

// Randomizer on, with this secondary (-1: his own stays) and melee.
void GiveRenownTestRoll(int merc, TFClassType playing, int secondary, int melee)
{
    g_RenownModifierBits = 1 << view_as<int>(Modifier_Randomizer);
    RollRenownRandomizer(merc);
    g_RandomizerClass[merc] = playing;
    g_RandomizerRow[merc][0] = -1;
    g_RandomizerRow[merc][1] = FindRenownRandomizerRow(secondary);
    g_RandomizerRow[merc][2] = FindRenownRandomizerRow(melee);
    ApplyRenownRandomizer(merc);
}

int FindRenownRandomizerRow(int defindex)
{
    RenownRandomizerWeapon weapon;
    for (int row = 0; row < sizeof(g_RenownRandomizerWeapons); row++)
    {
        ReadRenownRandomizerWeapon(row, weapon);
        if (weapon.defindex == defindex)
        {
            return row;
        }
    }
    return -1;
}

bool HasRenownTestLoadoutItem(int client, int defindex)
{
    for (int index = 0; index < g_TfLoadoutCount[client]; index++)
    {
        if (g_TfLoadoutDefindex[client][index] == defindex)
        {
            return true;
        }
    }
    return false;
}

public void RenownTest_Grapple()
{
    ConVar enable = FindConVar(RENOWN_GRAPPLE_CVAR);
    AssertTrue("TF2 has the hook's switch", enable != null);
    if (enable == null || g_GrappleCvarBefore != -1)
    {
        return;
    }
    int before = enable.IntValue;
    int merc = CreateRenownPlayTestMerc("Renown Test Merc Hook", TFClass_Soldier);
    bool ready = merc > 0 && IsPlayerAlive(merc);
    bool given, once, taken;
    ApplyRenownGrapple();
    int on = enable.IntValue;
    if (ready)
    {
        GiveRenownGrapple(merc);
        int hook = FindRenownGrapple(merc);
        given = hook != -1;
        GiveRenownGrapple(merc);
        once = FindRenownGrapple(merc) == hook;
    }
    ClearRenownGrapple(true);
    if (ready)
    {
        taken = FindRenownGrapple(merc) == -1;
    }
    KickRenownModifierTestClient(merc);
    AssertEq("on: hooks work", on, 1);
    AssertEq("off: the server's own value", enable.IntValue, before);
    AssertTrue("a merc stand-in spawned", ready);
    AssertTrue("he got a hook", given);
    AssertTrue("only one", once);
    AssertTrue("off: it is taken back", taken);

    // A robot spawn point is out of bounds, whichever rule the map uses.
    int spawn = -1;
    float point[3];
    int points = 0;
    int guarded = 0;
    while ((spawn = FindEntityByClassname(spawn, "info_player_teamspawn")) != -1)
    {
        if (GetRenownSpawnPointTeam(spawn) == RenownRobotTeam())
        {
            points++;
            GetEntPropVector(spawn, Prop_Data, "m_vecAbsOrigin", point);
            guarded += IsRenownInRobotSpawn(point) ? 1 : 0;
        }
    }
    AssertTrue("the robots' spawn is guarded", points == 0 || guarded > 0);
}

public void RenownTest_Mannpower()
{
    for (int kind = 0; kind < RENOWN_POWERUP_COUNT; kind++)
    {
        AssertTrue(g_PowerupModels[kind], FileExists(g_PowerupModels[kind], true));
        AssertEq("its model names it", GetRenownPowerupByModel(g_PowerupModels[kind]), kind);
    }
    AssertEq("another model names none", GetRenownPowerupByModel("models/items/ammopack_small.mdl"), -1);
    if (g_PowerupsOn)
    {
        return;
    }
    int merc = CreateRenownPlayTestMerc("Renown Test Merc Rune", TFClass_Soldier);
    bool ready = merc > 0 && IsPlayerAlive(merc);
    bool placed, carried, taken, gone;
    if (ready)
    {
        g_PowerupsOn = true;
        float origin[3];
        GetClientAbsOrigin(merc, origin);
        placed = SpawnRenownPowerup(0, origin) && CountRenownPowerups() == 1;
        TickRenownPowerupMerc(merc);
        carried = GetRenownCarriedPowerup(merc) == 0;
        taken = CountRenownPowerups() == 0;
        ClearRenownPowerups();
        gone = GetRenownCarriedPowerup(merc) == -1;
    }
    KickRenownModifierTestClient(merc);
    AssertTrue("a merc stand-in spawned", ready);
    AssertTrue("a powerup is placed", placed);
    AssertTrue("he walks over it and carries it", carried);
    AssertTrue("it left the map", taken);
    AssertTrue("off: he carries nothing", gone);
}

public void RenownTest_OddJobs()
{
    AssertFalse("more and less damage never come together", IsRenownOddPair(Odd_Damage, Odd_Weak));
    AssertFalse("nor faster and slower", IsRenownOddPair(Odd_FireRate, Odd_Sluggish));
    AssertTrue("other pairs do", IsRenownOddPair(Odd_Damage, Odd_Sluggish));
    AssertEq("1.3 reads as 30", GetRenownOddNumber(Odd_Damage, 1.3), 30);
    AssertEq("0.75 reads as 25", GetRenownOddNumber(Odd_FireRate, 0.75), 25);
    AssertEq("a chance reads as a share", GetRenownOddNumber(Odd_Slow, 0.5), 50);
    AssertEq("seconds stay seconds", GetRenownOddNumber(Odd_Speed, 4.0), 4);
    char text[96];
    FormatEx(text, sizeof(text), g_OddTexts[Odd_Damage], 30);
    AssertTrue("a merc reads it", StrEqual(text, "30% more damage"));

    bool pairs = true;
    for (int roll = 0; roll < 60; roll++)
    {
        RollRenownOddJobs(0);
        for (int slot = 0; slot < RENOWN_ODD_SLOTS; slot++)
        {
            int good = g_OddGood[0][slot];
            int bad = g_OddBad[0][slot];
            pairs = pairs && good >= 0 && good < RENOWN_ODD_FIRST_BAD && bad >= RENOWN_ODD_FIRST_BAD && bad < Odd_Count && IsRenownOddPair(good, bad);
        }
    }
    ForgetRenownOddJobClient(0);
    AssertTrue("one good and one bad thing each time", pairs);

#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes") || g_OddJobsOn)
    {
        return;
    }
    int merc = CreateRenownPlayTestMerc("Renown Test Merc Jobs", TFClass_Soldier);
    bool ready = merc > 0 && IsPlayerAlive(merc);
    int named = 0;
    int left = 0;
    int weapon = ready ? GetRenownOddWeapon(merc, 0) : -1;
    if (weapon != -1)
    {
        for (int job = 0; job < Odd_Count; job++)
        {
            RollRenownOddJobs(merc);
            g_OddGood[merc][0] = job;
            g_OddBad[merc][0] = job;
            GiveRenownOddJobs(merc);
            named += TF2Attrib_GetByName(weapon, g_OddAttributes[job]) != Address_Null ? 1 : 0;
            StripRenownOddJobs(merc);
            left += TF2Attrib_GetByName(weapon, g_OddAttributes[job]) != Address_Null ? 1 : 0;
        }
    }
    KickRenownModifierTestClient(merc);
    AssertTrue("a merc stand-in with a weapon", weapon != -1);
    AssertEq("TF2 knows every attribute", named, Odd_Count);
    AssertEq("and none stays after", left, 0);
#endif
}
