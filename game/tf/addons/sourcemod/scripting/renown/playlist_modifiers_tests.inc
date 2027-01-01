#if defined _RENOWN_PLAYLIST_MODIFIERS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_MODIFIERS_TESTS_INCLUDED

// Unit tests: Crits Only, Instant Respawn, Fog, Big and Tiny, Class Wars and
// Fast Hands (#195). Included from tests_playlists.inc.

void RunRenownSquadModifierTests()
{
    RunRenownTestSuite("modifiers that clash", RenownTest_ModifierClash);
    RunRenownTestSuite("crits only", RenownTest_CritsOnly);
    RunRenownTestSuite("class wars", RenownTest_ClassWars);
    RunRenownTestSuite("fog scripts", RenownTest_FogScripts);
    RunRenownTestSuite("big and tiny", RenownTest_BigAndTiny);
    RunRenownTestSuite("x10 clips", RenownTest_X10Clips);
    RunRenownBotMultiplierTests();
    RunRenownPlayModifierTests();
}

public void RenownTest_ModifierClash()
{
    AssertEq("no modifiers", CleanRenownModifierBits(0), 0);
    int clean = ParseRenownModifierCsv("glass_cannon,instant_respawn,fog");
    AssertEq("three that agree all stay", CleanRenownModifierBits(clean), clean);
    AssertEq("Hardcore beats Instant Respawn", CleanRenownModifierBits(ParseRenownModifierCsv("instant_respawn,hardcore,fog")), ParseRenownModifierCsv("hardcore,fog"));
    AssertEq("No Respawns beats Instant Respawn", CleanRenownModifierBits(ParseRenownModifierCsv("no_respawn,instant_respawn")), ParseRenownModifierCsv("no_respawn"));
    AssertEq("Class Wars beats Randomizer", CleanRenownModifierBits(ParseRenownModifierCsv("class_wars,randomizer")), ParseRenownModifierCsv("class_wars"));
    AssertEq("Hardcore alone stays", CleanRenownModifierBits(ParseRenownModifierCsv("hardcore")), ParseRenownModifierCsv("hardcore"));

    // The list the playlist request sends (playlist_api.inc).
    char runs[512];
    ImplodeStrings(g_RenownModifierIds, RENOWN_MODIFIER_COUNT, ",", runs, sizeof(runs));
    int commas = 0;
    for (int index = 0; runs[index] != '\0'; index++)
    {
        commas += runs[index] == ',' ? 1 : 0;
    }
    AssertEq("the list sent to the API names every modifier", commas + 1, RENOWN_MODIFIER_COUNT);
    char last[32];
    strcopy(last, sizeof(last), g_RenownModifierIds[RENOWN_MODIFIER_COUNT - 1]);
    AssertTrue("the list is not cut off", strlen(runs) > strlen(last) && StrEqual(runs[strlen(runs) - strlen(last)], last));
    AssertEq("one id for each modifier", RENOWN_MODIFIER_COUNT, view_as<int>(Modifier_Count));
}

public void RenownTest_CritsOnly()
{
    int savedBits = g_RenownModifierBits;
    int robot = CreateRenownTestRobot("Renown Test Crit Robot", false, 1.0);
    // The name makes the self-test count it as a merc (tests.inc).
    int merc = CreateFakeClient("Renown Test Merc Crits");
    if (merc > 0)
    {
        ChangeClientTeam(merc, RenownMercTeam());
        TF2_SetPlayerClass(merc, TFClass_Soldier);
        TF2_RespawnPlayer(merc);
    }
    bool ready = robot > 0 && merc > 0 && IsRenownRobotMerc(merc) && GetClientTeam(robot) == RenownRobotTeam();
    bool off, on, twice, fromRobot, self, tank;
    int hit = DMG_BULLET;
    if (ready)
    {
        g_RenownModifierBits = 0;
        off = ApplyRenownCritsOnly(robot, merc, hit);
        g_RenownModifierBits = 1 << view_as<int>(Modifier_CritsOnly);
        on = ApplyRenownCritsOnly(robot, merc, hit) && (hit & DMG_CRIT) != 0 && (hit & DMG_BULLET) != 0;
        twice = ApplyRenownCritsOnly(robot, merc, hit);
        int other = DMG_BULLET;
        fromRobot = ApplyRenownCritsOnly(merc, robot, other);
        self = ApplyRenownCritsOnly(merc, merc, other);
        tank = ApplyRenownCritsOnly(MaxClients + 1, merc, other);
    }
    g_RenownModifierBits = savedBits;
    KickRenownModifierTestClient(robot);
    KickRenownModifierTestClient(merc);
    AssertTrue("a robot and a merc stand-in joined", ready);
    AssertFalse("off: a hit stays as it is", off);
    AssertTrue("on: a merc's hit on a robot is a crit", on);
    AssertFalse("a hit that crits already is left alone", twice);
    AssertFalse("a robot's hit on a merc is no crit", fromRobot);
    AssertFalse("a merc who hurts himself does not crit", self);
    AssertTrue("a Tank takes crits too", tank);

    char scales[128];
    float health, damage;
    g_CvarScaleModifiers.GetDefault(scales, sizeof(scales));
    AssertTrue("robots under Crits Only have a multiplier", ReadRenownModifierScale(scales, "crits_only", health, damage));
    AssertTrue("twice the health, the same damage", FloatAbs(health - 2.0) < 0.001 && FloatAbs(damage - 1.0) < 0.001);
}

public void RenownTest_ClassWars()
{
    AssertEq("a label for each class", sizeof(g_RenownClassLabels), view_as<int>(TFClass_Engineer) + 1);
    AssertEq("a joinclass word for each class", sizeof(g_RenownJoinClassNames), view_as<int>(TFClass_Engineer) + 1);
    for (int index = 0; index < sizeof(g_RenownClassWarsPool); index++)
    {
        // SourceMod knows every word but "heavyweapons", which is TF2's own.
        TFClassType playing = g_RenownClassWarsPool[index];
        char text[64];
        FormatEx(text, sizeof(text), "joinclass word of %s", g_RenownClassLabels[view_as<int>(playing)]);
        AssertTrue(text, playing == TFClass_Heavy ? StrEqual(g_RenownJoinClassNames[view_as<int>(playing)], "heavyweapons") : TF2_GetClass(g_RenownJoinClassNames[view_as<int>(playing)]) == playing);
    }

    int savedBits = g_RenownModifierBits;
    TFClassType savedClass = g_RenownClassWarsClass;
    g_RenownModifierBits = 1 << view_as<int>(Modifier_ClassWars);
    g_RenownClassWarsClass = TFClass_Unknown;
    RollRenownClassWarsClass();
    TFClassType first = g_RenownClassWarsClass;
    bool kept = true;
    for (int again = 0; again < 20; again++)
    {
        RollRenownClassWarsClass();
        kept = kept && g_RenownClassWarsClass == first;
    }
    g_RenownModifierBits = 0;
    RollRenownClassWarsClass();
    TFClassType after = g_RenownClassWarsClass;
    g_RenownModifierBits = savedBits;
    g_RenownClassWarsClass = savedClass;
    AssertTrue("a class is rolled", first != TFClass_Unknown);
    AssertTrue("another answer for the map keeps it", kept);
    AssertTrue("off: any class again", after == TFClass_Unknown);
}

// SetVariantString cuts a longer script, which then does nothing.
public void RenownTest_FogScripts()
{
    AssertTrue("keeping a robot's sight fits", strlen(RENOWN_FOG_KEEP_SIGHT) < 128);
    AssertTrue("cutting a robot's sight fits", strlen(RENOWN_FOG_CUT_SIGHT) < 128);
    AssertTrue("giving a robot's sight back fits", strlen(RENOWN_FOG_FREE_SIGHT) < 128);
}

public void RenownTest_BigAndTiny()
{
    int robot = CreateRenownTestRobot("Renown Test Big Robot", false, 1.2);
    AssertTrue("a robot stand-in joined", robot > 0);
    if (robot <= 0)
    {
        return;
    }
    ForgetRenownSquadClient(robot);
    bool common = IsRenownCommonRobot(robot);
    ApplyRenownModifierSize(robot, RENOWN_BIG_ROBOT_SCALE);
    float big = GetRenownTestScale(robot);
    ApplyRenownModifierSize(robot, RENOWN_BIG_ROBOT_SCALE);
    float again = GetRenownTestScale(robot);
    // A new life that kept its size, as TF2 may leave it.
    g_RenownSizeFactor[robot] = 0.0;
    ApplyRenownModifierSize(robot, RENOWN_BIG_ROBOT_SCALE);
    float kept = GetRenownTestScale(robot);
    ClearRenownModifierSize(robot);
    float back = GetRenownTestScale(robot);
    SetEntProp(robot, Prop_Send, "m_bIsMiniBoss", 1);
    bool giant = IsRenownCommonRobot(robot);
    KickRenownModifierTestClient(robot);
    AssertTrue("a common robot grows", common);
    AssertFalse("a giant does not", giant);
    AssertTrue("a third bigger than its own size", FloatAbs(big - 1.62) < 0.01);
    AssertTrue("once only", FloatAbs(again - 1.62) < 0.01);
    AssertTrue("not again over a respawn", FloatAbs(kept - 1.62) < 0.01);
    AssertTrue("its own size comes back", FloatAbs(back - 1.2) < 0.01);
}

// Ten times the clip in every life, and back on after TF2 took it off.
public void RenownTest_X10Clips()
{
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes"))
    {
        return;
    }
    // The name makes the self-test count it as a merc (tests.inc).
    int merc = CreateFakeClient("Renown Test Merc Clips");
    if (merc <= 0)
    {
        return;
    }
    ChangeClientTeam(merc, RenownMercTeam());
    TF2_SetPlayerClass(merc, TFClass_Scout);
    TF2_RespawnPlayer(merc);
    g_RenownX10Applied[merc] = false;
    int plain = GetRenownTestClip(merc);
    ApplyRenownX10Loadout(merc);
    int first = GetRenownTestClip(merc);
    // The next life: TF2 fills the clips, then the spawn timer runs.
    TF2_RespawnPlayer(merc);
    g_RenownX10Applied[merc] = false;
    ApplyRenownX10Loadout(merc);
    int second = GetRenownTestClip(merc);
    ClearRenownX10Loadout(merc);

    int savedBits = g_RenownModifierBits;
    g_RenownModifierBits = 1 << view_as<int>(Modifier_FastHands);
    g_RenownFastHandsApplied[merc] = false;
    ApplyRenownFastHands(merc);
    RestoreRenownFastHands(merc);
    bool left = g_RenownFastHandsApplied[merc];
    TF2Attrib_RemoveByDefIndex(merc, RENOWN_ATTRIBUTE_MOVE_SPEED);
    RestoreRenownFastHands(merc);
    bool again = !g_RenownFastHandsApplied[merc];
    g_RenownModifierBits = savedBits;
    KickRenownModifierTestClient(merc);

    AssertTrue("the merc has a clip", plain > 0);
    AssertEq("ten times the clip", first, plain * RENOWN_X10_SCALE);
    AssertEq("the same in the next life", second, first);
    AssertTrue("Fast Hands still there is left alone", left);
    AssertTrue("Fast Hands that TF2 took off goes on again", again);
#endif
}

int GetRenownTestClip(int client)
{
    int weapon = GetPlayerWeaponSlot(client, 0);
    return weapon != -1 ? GetEntProp(weapon, Prop_Send, "m_iClip1") : 0;
}

void KickRenownModifierTestClient(int client)
{
    if (client > 0 && IsClientInGame(client))
    {
        // Gone at once: later suites count the mercs on RED.
        KickClientEx(client, "Renown test");
    }
}

#include "renown/bot_multiplier_tests.inc"
#include "renown/playlist_play_modifiers_tests.inc"
