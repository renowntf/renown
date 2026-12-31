#if defined _RENOWN_WEAPON_LOOKS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPON_LOOKS_TESTS_INCLUDED

// Every class's weapons and their copies, in game (#194).
#include "renown/mastery_live_tests.inc"
// Which copy of each Australium weapon turns gold (#350).
#include "renown/weapon_gold_live_tests.inc"

// Weapon looks: tests (RENOWN_TESTS builds only). Included from renown.sp's
// test block, after tests.inc.
//
// The unit suites run from tests.inc: the pure rules, and the plugin's
// mirror checked against the "weapon_looks" section of the fixtures, which
// tools/plugin-test-fixtures-weapon-looks.ts writes from game-data's
// cosmetics/weapons.ts.
//
// sm_renown_test_weaponlooks checks the looks in a running game: it spawns a
// stand-in merc (IsRenownTestMerc) and a plain bot as Soldiers, gives both a
// sheen and an Australium Rocket Launcher, and a second later checks that
// only the merc's weapons wear them, that a second dressing changes nothing,
// that the TF2 loadout read does not report them as the merc's own item,
// that a sheen picked for one weapon shows on that weapon alone, and that an
// empty answer takes them off. Needs tf2attributes; without it
// the live part says so and checks that nothing was set. Then the merc gets
// every copy of the nineteen Australium weapons (weapon_gold_live_tests.inc).

#if defined RENOWN_TESTS
#include <testing>

#define RENOWN_WEAPON_LOOKS_LIVE_MERC "Renown Test Merc Looks"
#define RENOWN_WEAPON_LOOKS_LIVE_BOT "Renown Looks Bot"
// TF2's Rocket Launcher (Upgradeable), the copy with a gold style.
#define RENOWN_WEAPON_LOOKS_GOLD_ROCKET 205
// TF2's stock Rocket Launcher, which has none.
#define RENOWN_WEAPON_LOOKS_STOCK_ROCKET 18
#define RENOWN_WEAPON_LOOKS_LIVE_SHEEN 4
// The sheen the live test puts on the Rocket Launcher alone.
#define RENOWN_WEAPON_LOOKS_LIVE_OWN_SHEEN 7

int g_RenownWeaponLooksLiveMerc;
int g_RenownWeaponLooksLiveBot;
int g_RenownWeaponLooksLiveFailed;

void InitRenownWeaponLooksTests()
{
    RegServerCmd("sm_renown_test_weaponlooks", Command_RenownTestWeaponLooks, "Test build: check Renown sheens and Australium weapons in game with a stand-in merc and a bot");
}

void RunRenownWeaponLooksTests()
{
    RunRenownTestSuite("weapon look rules", RenownTest_WeaponLookRules);
    RunRenownTestSuite("weapon looks match game-data", RenownTest_WeaponLookParity);
    // Defined in seasonal_models_tests.inc.
    RunRenownHolidayLookTests();
}

// A slot with nobody in it, for a stand-in merc's looks.
int FindRenownWeaponLooksTestSlot()
{
    for (int client = MaxClients; client >= 1; client--)
    {
        if (!IsClientConnected(client))
        {
            return client;
        }
    }
    return 0;
}

public void RenownTest_WeaponLookRules()
{
    AssertEq("no sheen", CleanRenownWeaponSheen(0), 0);
    AssertEq("Team Shine is sheen 1", CleanRenownWeaponSheen(1), 1);
    AssertEq("Hot Rod is sheen 7", CleanRenownWeaponSheen(7), 7);
    AssertEq("there is no sheen 8", CleanRenownWeaponSheen(8), 0);
    AssertEq("a negative sheen is none", CleanRenownWeaponSheen(-3), 0);

    AssertEq("no sheen, no killstreak", CleanRenownWeaponTier(0, 3), 0);
    AssertEq("a sheen without a tier is Specialized", CleanRenownWeaponTier(4, 0), RENOWN_WEAPON_SHEEN_TIER);
    AssertEq("plain Killstreak is raised to Specialized", CleanRenownWeaponTier(4, 1), RENOWN_WEAPON_SHEEN_TIER);
    AssertEq("Professional stays", CleanRenownWeaponTier(4, 3), 3);
    AssertEq("a tier above Professional is Professional", CleanRenownWeaponTier(4, 9), 3);

    AssertTrue("the Upgradeable Scattergun has a gold style", IsRenownGoldItem(200));
    AssertTrue("the Ambassador has a gold style", IsRenownGoldItem(61));
    AssertFalse("the stock Rocket Launcher has none", IsRenownGoldItem(RENOWN_WEAPON_LOOKS_STOCK_ROCKET));
    AssertTrue("the plain SMG has one", IsRenownGoldItem(16));
    AssertFalse("the Festive Black Box has none in its model", IsRenownGoldItem(1085));
    AssertFalse("item 0 has none", IsRenownGoldItem(0));

    int merc = FindRenownWeaponLooksTestSlot();
    AssertTrue("a free slot for a stand-in", merc != 0);
    int gold[] = { 200, RENOWN_WEAPON_LOOKS_STOCK_ROCKET, 200, 424, -1 };
    SetRenownWeaponLooks(merc, 9, 2, gold, sizeof(gold));
    AssertEq("an unknown sheen is dropped", g_RenownWeaponSheen[merc], 0);
    AssertEq("and so is its killstreak", g_RenownWeaponTier[merc], 0);
    AssertEq("only gold-style items are kept, once each", g_RenownWeaponGoldCount[merc], 2);
    AssertTrue("the Scattergun is gold", RenownMercHasGold(merc, 200));
    AssertTrue("the Tomislav is gold", RenownMercHasGold(merc, 424));
    AssertFalse("the stock Rocket Launcher is not", RenownMercHasGold(merc, RENOWN_WEAPON_LOOKS_STOCK_ROCKET));

    // One of the two taken off in the Loadout: the answer names the other.
    int left[] = { 424 };
    SetRenownWeaponLooks(merc, 0, 0, left, sizeof(left));
    AssertFalse("a weapon taken off is not gold", RenownMercHasGold(merc, 200));
    AssertTrue("the other one stays gold", RenownMercHasGold(merc, 424));

    int none[1];
    SetRenownWeaponLooks(merc, 6, 0, none, 0);
    AssertEq("Villainous Violet", g_RenownWeaponSheen[merc], 6);
    AssertEq("worn Specialized", g_RenownWeaponTier[merc], RENOWN_WEAPON_SHEEN_TIER);
    AssertEq("a new answer replaces the gold", g_RenownWeaponGoldCount[merc], 0);
    ResetRenownWeaponLooks(merc);
    AssertEq("a reset takes the sheen off", g_RenownWeaponSheen[merc], 0);

    // A sheen on one weapon wins there, and only there.
    int tier;
    SetRenownWeaponLooks(merc, 4, 0, none, 0);
    SetRenownWeaponOwnSheen(merc, 13, 7, 2);
    SetRenownWeaponOwnSheen(merc, 200, 7, 0);
    SetRenownWeaponOwnSheen(merc, 18, 9, 2);
    SetRenownWeaponOwnSheen(merc, -1, 7, 2);
    AssertEq("the Scattergun wears its own sheen", GetRenownWeaponSheenFor(merc, 13, tier), 7);
    AssertEq("as a Specialized Killstreak", tier, RENOWN_WEAPON_SHEEN_TIER);
    AssertEq("so does its Upgradeable copy", GetRenownWeaponSheenFor(merc, 200, tier), 7);
    AssertEq("the tier is never missing", tier, RENOWN_WEAPON_SHEEN_TIER);
    AssertEq("an unknown sheen on one weapon is no pick", GetRenownWeaponSheenFor(merc, RENOWN_WEAPON_LOOKS_STOCK_ROCKET, tier), 4);
    AssertEq("another weapon follows the sheen on every weapon", GetRenownWeaponSheenFor(merc, 14, tier), 4);
    AssertEq("an item off the roster does too", GetRenownWeaponSheenFor(merc, -1, tier), 4);
    SetRenownWeaponLooks(merc, 0, 0, none, 0);
    AssertEq("a new answer takes the pick off", GetRenownWeaponSheenFor(merc, 13, tier), 0);
    AssertEq("and its killstreak", tier, 0);
    SetRenownWeaponOwnSheen(merc, 13, 3, 2);
    AssertEq("a pick needs no sheen on every weapon", GetRenownWeaponSheenFor(merc, 13, tier), 3);
    AssertEq("the others then have none", GetRenownWeaponSheenFor(merc, 14, tier), 0);
    ResetRenownWeaponLooks(merc);
    AssertEq("a reset takes the picks off too", GetRenownWeaponSheenFor(merc, 13, tier), 0);
    AssertEq("nobody wears nothing", GetRenownWeaponSheenFor(0, 13, tier), 0);

    AssertTrue("a merc never asked for is asked for at a spawn", ShouldAskRenownLookAtSpawn(0.0, 100.0));
    AssertFalse("not again a second later", ShouldAskRenownLookAtSpawn(100.0, 101.0));
    AssertFalse("nor just before the wait is over", ShouldAskRenownLookAtSpawn(100.0, 99.5 + RENOWN_WEAPON_LOOK_ASK_SECONDS));
    AssertTrue("again once it is", ShouldAskRenownLookAtSpawn(100.0, 100.0 + RENOWN_WEAPON_LOOK_ASK_SECONDS));
    AssertTrue("a clock that went back never blocks", ShouldAskRenownLookAtSpawn(100.0, 5.0));

    AssertEq("only the four look attributes are this file's", RenownWeaponLookBit(RENOWN_TF_ATTR_PAINT), 0);
#if defined _tf2attributes_included
    // The first war paint is number 0, so the attribute counts, not its value.
    int painted[] = { RENOWN_TF_ATTR_KILLSTREAK, RENOWN_TF_ATTR_WAR_PAINT };
    AssertTrue("a merc's own war paint is seen", RenownWeaponHasWarPaint(0, painted, sizeof(painted)));
    AssertFalse("a killstreak alone is no war paint", RenownWeaponHasWarPaint(0, painted, 1));
#endif
    AssertFalse("a client index is never a weapon", IsRenownWeaponLookAttribute(merc, RENOWN_TF_ATTR_SHEEN));
}

public void RenownTest_WeaponLookParity()
{
    RequireRenownTestFixture("weapon_looks");
    char mine[256];
    for (int index = 0; index < sizeof(g_RenownGoldItems); index++)
    {
        Format(mine, sizeof(mine), "%s%s%d", mine, index == 0 ? "" : ",", g_RenownGoldItems[index]);
    }
    char theirs[256];
    g_RenownTestFixtures.GetString("gold_items", theirs, sizeof(theirs));
    AssertStrEq("the gold-style items, in order", mine, theirs);

    mine[0] = '\0';
    for (int sheen = 1; sheen <= RENOWN_WEAPON_SHEEN_MAX; sheen++)
    {
        Format(mine, sizeof(mine), "%s%s%d", mine, sheen == 1 ? "" : ",", sheen);
    }
    g_RenownTestFixtures.GetString("sheens", theirs, sizeof(theirs));
    AssertStrEq("the sheen numbers", mine, theirs);
    AssertEq("the killstreak tier a sheen is worn with", RENOWN_WEAPON_SHEEN_TIER, g_RenownTestFixtures.GetNum("killstreak", -1));
}

// ---------------------------------------------------------------- live

void NoteRenownWeaponLooksLive(const char[] check, bool passed)
{
    PrintToServer("%s weapon looks live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownWeaponLooksLiveFailed++;
    }
}

int SpawnRenownWeaponLooksSoldier(const char[] name)
{
    int client = CreateFakeClient(name);
    if (client <= 0)
    {
        return 0;
    }
    ChangeClientTeam(client, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(client, TFClass_Soldier, false, true);
    TF2_RespawnPlayer(client);
    return GetClientUserId(client);
}

public Action Command_RenownTestWeaponLooks(int args)
{
    RunRenownWeaponLooksTests();
    g_RenownWeaponLooksLiveFailed = 0;
    g_RenownWeaponLooksLiveMerc = SpawnRenownWeaponLooksSoldier(RENOWN_WEAPON_LOOKS_LIVE_MERC);
    g_RenownWeaponLooksLiveBot = SpawnRenownWeaponLooksSoldier(RENOWN_WEAPON_LOOKS_LIVE_BOT);
    CreateTimer(1.0, Timer_RenownTestWeaponLooks, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

// Gives a client the live test's answer: sheen 4, and the Australium Rocket
// Launcher (plus the stock one, which must be dropped).
void GiveRenownWeaponLooksLiveAnswer(int client)
{
    int gold[] = { RENOWN_WEAPON_LOOKS_GOLD_ROCKET, RENOWN_WEAPON_LOOKS_STOCK_ROCKET };
    SetRenownWeaponLooks(client, RENOWN_WEAPON_LOOKS_LIVE_SHEEN, 0, gold, sizeof(gold));
}

public Action Timer_RenownTestWeaponLooks(Handle timer)
{
    int merc = GetClientOfUserId(g_RenownWeaponLooksLiveMerc);
    int bot = GetClientOfUserId(g_RenownWeaponLooksLiveBot);
    bool mercAlive = merc > 0 && IsPlayerAlive(merc);
    bool botAlive = bot > 0 && IsPlayerAlive(bot);
    NoteRenownWeaponLooksLive("the stand-in merc spawned as a Soldier", mercAlive);
    NoteRenownWeaponLooksLive("the bot spawned holding a weapon", botAlive && GetPlayerWeaponSlot(bot, 0) > MaxClients);
    if (botAlive)
    {
        GiveRenownWeaponLooksLiveAnswer(bot);
        NoteRenownWeaponLooksLive("a plain bot's weapons are never dressed", DressRenownWeaponLooks(bot) == 0);
    }
    if (mercAlive)
    {
        CheckRenownWeaponLooksLiveMerc(merc);
        RunRenownWeaponGoldLive(merc);
    }
    if (merc > 0)
    {
        KickClient(merc, "Renown test");
    }
    if (bot > 0)
    {
        KickClient(bot, "Renown test");
    }
    PrintToServer("%s weapon looks live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownWeaponLooksLiveFailed);
    return Plugin_Stop;
}

void CheckRenownWeaponLooksLiveMerc(int merc)
{
    int primary = GetPlayerWeaponSlot(merc, 0);
    NoteRenownWeaponLooksLive("the merc holds a primary", primary > MaxClients);
    if (primary <= MaxClients)
    {
        return;
    }
    bool attributes = LibraryExists("tf2attributes");
    PrintToServer("%s weapon looks live: tf2attributes %s", RENOWN_TEST_TAG, attributes ? "running" : "absent");
    // The stand-in holds the stock Rocket Launcher, which has no gold style:
    // it stands in for the Upgradeable copy by taking its item definition.
    SetEntProp(primary, Prop_Send, "m_iItemDefinitionIndex", RENOWN_WEAPON_LOOKS_GOLD_ROCKET);
    GiveRenownWeaponLooksLiveAnswer(merc);
    int changed = DressRenownWeaponLooks(merc);
    if (!attributes)
    {
        NoteRenownWeaponLooksLive("without tf2attributes nothing is set", changed == 0);
        return;
    }
#if defined _tf2attributes_included
    NoteRenownWeaponLooksLive("all three weapons were dressed", changed == 3);
    for (int slot = 0; slot <= 2; slot++)
    {
        int weapon = GetPlayerWeaponSlot(merc, slot);
        char text[96];
        FormatEx(text, sizeof(text), "slot %d wears sheen %d", slot, RENOWN_WEAPON_LOOKS_LIVE_SHEEN);
        NoteRenownWeaponLooksLive(text, RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_SHEEN) == RENOWN_WEAPON_LOOKS_LIVE_SHEEN);
        FormatEx(text, sizeof(text), "slot %d is a Specialized Killstreak", slot);
        NoteRenownWeaponLooksLive(text, RenownWeaponLooksLiveValue(weapon, RENOWN_TF_ATTR_KILLSTREAK) == RENOWN_WEAPON_SHEEN_TIER);
    }
    NoteRenownWeaponLooksLive("the Rocket Launcher is Australium", RenownWeaponLooksLiveValue(primary, RENOWN_TF_ATTR_AUSTRALIUM) == 1);
    NoteRenownWeaponLooksLive("in its gold style", RenownWeaponLooksLiveValue(primary, RENOWN_TF_ATTR_STYLE_OVERRIDE) == 1);
    NoteRenownWeaponLooksLive("the melee is not gold", RenownWeaponLooksLiveValue(GetPlayerWeaponSlot(merc, 2), RENOWN_TF_ATTR_AUSTRALIUM) == 0);
    NoteRenownWeaponLooksLive("a second dressing changes nothing", DressRenownWeaponLooks(merc) == 0);

    // A sheen picked for the Rocket Launcher alone.
    SetRenownWeaponOwnSheen(merc, RENOWN_WEAPON_LOOKS_GOLD_ROCKET, RENOWN_WEAPON_LOOKS_LIVE_OWN_SHEEN, 0);
    NoteRenownWeaponLooksLive("a pick for one weapon changes that weapon alone", DressRenownWeaponLooks(merc) == 1);
    NoteRenownWeaponLooksLive("the Rocket Launcher wears its own sheen", RenownWeaponLooksLiveValue(primary, RENOWN_TF_ATTR_SHEEN) == RENOWN_WEAPON_LOOKS_LIVE_OWN_SHEEN);
    NoteRenownWeaponLooksLive("the melee keeps the sheen on every weapon", RenownWeaponLooksLiveValue(GetPlayerWeaponSlot(merc, 2), RENOWN_TF_ATTR_SHEEN) == RENOWN_WEAPON_LOOKS_LIVE_SHEEN);

    // The TF2 loadout read, as the next resupply would run it.
    Frame_RenownTfLoadout(GetClientUserId(merc));
    int read = FindRenownTfLiveItem(merc, 0);
    NoteRenownWeaponLooksLive("the loadout read took the primary", read >= 0);
    if (read >= 0)
    {
        NoteRenownWeaponLooksLive("a Renown sheen is not reported as the merc's own killstreak", g_TfLoadoutDetail[merc][read][RenownTfDetail_Killstreak] == 0);
        NoteRenownWeaponLooksLive("Renown gold is not reported as the merc's own Australium", g_TfLoadoutDetail[merc][read][RenownTfDetail_Australium] == 0);
    }

    int none[1];
    SetRenownWeaponLooks(merc, 0, 0, none, 0);
    NoteRenownWeaponLooksLive("an empty answer takes the looks off", DressRenownWeaponLooks(merc) == 3);
    NoteRenownWeaponLooksLive("no sheen is left", RenownWeaponLooksLiveValue(primary, RENOWN_TF_ATTR_SHEEN) == 0);
    NoteRenownWeaponLooksLive("no gold is left", RenownWeaponLooksLiveValue(primary, RENOWN_TF_ATTR_AUSTRALIUM) == 0);
#endif
}

#if defined _tf2attributes_included
// An attribute's value on the weapon entity, rounded, or 0 without it.
int RenownWeaponLooksLiveValue(int weapon, int attribute)
{
    if (weapon <= MaxClients)
    {
        return 0;
    }
    Address address = TF2Attrib_GetByDefIndex(weapon, attribute);
    return address == Address_Null ? 0 : RoundFloat(TF2Attrib_GetValue(address));
}
#endif
#endif
