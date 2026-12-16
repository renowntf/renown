#if defined _RENOWN_ROBOT_SCALE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_SCALE_TESTS_INCLUDED

// Robots scale with the squad and with modifiers (robot_scale.inc, #123).
//   - The rules alone, on the shipped numbers.
//   - With two stand-in mercs on the map that is up: the base moves, so the
//     same two are one over, exactly, or four under it, and TF2's population
//     multipliers are read back.
// What a real robot then spawns with and hits for is the self-test's part
// (tests/renown_selftest_scale.inc). Included from tests.inc.

public void RenownTest_RobotScaleRules()
{
    AssertTrue("6 defenders: stock health", RenownExpNear(RenownSquadScale(6, 6, 0.12, 0.5), 1.0));
    AssertTrue("7 defenders: +12% health", RenownExpNear(RenownSquadScale(7, 6, 0.12, 0.5), 1.12));
    AssertTrue("10 defenders: +48% health", RenownExpNear(RenownSquadScale(10, 6, 0.12, 0.5), 1.48));
    AssertTrue("10 defenders: +20% damage", RenownExpNear(RenownSquadScale(10, 6, 0.05, 0.5), 1.2));
    AssertTrue("4 defenders: -24% health", RenownExpNear(RenownSquadScale(4, 6, 0.12, 0.5), 0.76));
    AssertTrue("1 defender: the floor", RenownExpNear(RenownSquadScale(1, 6, 0.12, 0.5), 0.5));
    AssertTrue("1 defender: -25% damage", RenownExpNear(RenownSquadScale(1, 6, 0.05, 0.5), 0.75));
    AssertTrue("nobody: stock", RenownExpNear(RenownSquadScale(0, 6, 0.12, 0.5), 1.0));

    char list[256];
    g_CvarScaleModifiers.GetDefault(list, sizeof(list));
    float health = -1.0;
    float damage = -1.0;
    AssertTrue("x10 is in the shipped list", ReadRenownModifierScale(list, "x10", health, damage));
    AssertTrue("x10: 2.5x health, 1.25x damage", RenownExpNear(health, 2.5) && RenownExpNear(damage, 1.25));
    AssertFalse("a modifier not in the list changes nothing", ReadRenownModifierScale(list, "low_gravity", health, damage));
    AssertTrue("the second of a list with commas", ReadRenownModifierScale("x10:2:1, low_gravity:1.5:1.1", "low_gravity", health, damage) && RenownExpNear(health, 1.5));
    AssertFalse("a zero is not a factor", ReadRenownModifierScale("x10:0:1", "x10", health, damage));
    AssertFalse("half a rule is not one", ReadRenownModifierScale("x10:2", "x10", health, damage));
}

// TF2's two multipliers, in percent: health x 1000 + damage.
int ReadRenownTestRobotScale()
{
    ConVar health = FindConVar("tf_populator_health_multiplier");
    ConVar damage = FindConVar("tf_populator_damage_multiplier");
    if (health == null || damage == null)
    {
        return -1;
    }
    return RoundToNearest(health.FloatValue * 100.0) * 1000 + RoundToNearest(damage.FloatValue * 100.0);
}

int TickRenownTestRobotScale(int base)
{
    g_CvarScaleBase.SetInt(base);
    TickRenownRobotScale();
    return ReadRenownTestRobotScale();
}

public void RenownTest_RobotScaleLive()
{
    RenownMode savedMode = g_Mode;
    int savedBits = g_RenownModifierBits;
    int savedBase = g_CvarScaleBase.IntValue;
    char savedObjective[16];
    g_CvarObjective.GetString(savedObjective, sizeof(savedObjective));
    bool savedInvasion = g_RenownInvasion;
    g_Mode = Mode_Rift;
    g_RenownModifierBits = 0;
    g_RenownInvasion = false;
    g_CvarObjective.SetString("none");

    int first = CreateRenownExpTestMerc("Scale A");
    int second = CreateRenownExpTestMerc("Scale B");
    int squad = CountRenownScaleSquad();
    int equal = TickRenownTestRobotScale(squad);
    int over = TickRenownTestRobotScale(squad - 1);
    int under = TickRenownTestRobotScale(squad + 4);
    g_RenownModifierBits = 1 << view_as<int>(Modifier_X10);
    int overX10 = TickRenownTestRobotScale(squad - 1);
    int equalX10 = TickRenownTestRobotScale(squad);
    g_CvarScaleHealthCap.SetFloat(2.0);
    int capped = TickRenownTestRobotScale(squad);
    g_CvarScaleHealthCap.RestoreDefault();
    g_CvarScale.SetBool(false);
    int off = TickRenownTestRobotScale(squad - 1);
    g_CvarScale.SetBool(true);

    g_Mode = Mode_Expedition;
    g_CvarObjective.SetString("escort");
    int escort = TickRenownTestRobotScale(squad - 1);
    g_CvarObjective.SetString("gauntlet");
    int gauntlet = TickRenownTestRobotScale(squad - 1);
    g_RenownModifierBits = 0;

    // Invasion: RED's bots are no population's, so TF2's values stay stock
    // and the hits carry the scale.
    g_RenownScaleHealth = 2.0;
    g_RenownScaleDamage = 1.5;
    float untouched = 100.0;
    bool stockChanged = ApplyRenownInvasionScale(first, second, untouched);
    int bot = CreateFakeClient("Renown scale bot");
    if (bot > 0)
    {
        OpenRenownTestRed();
        ChangeClientTeam(bot, view_as<int>(TFTeam_Red));
    }
    g_RenownInvasion = true;
    float onBot = 100.0;
    float byBot = 100.0;
    if (bot > 0)
    {
        ApplyRenownInvasionScale(bot, first, onBot);
        ApplyRenownInvasionScale(first, bot, byBot);
        KickClient(bot, "Renown test");
    }
    g_RenownInvasion = savedInvasion;
    g_CvarObjective.SetString(savedObjective);
    g_Mode = savedMode;
    g_RenownModifierBits = savedBits;
    g_CvarScaleBase.SetInt(savedBase);
    g_RenownScaleSet = true;
    ResetRenownRobotScale();
    int reset = ReadRenownTestRobotScale();
    KickRenownExpTestMerc(second);
    KickRenownExpTestMerc(first);

    AssertTrue("the two stand-in mercs count", squad >= 2);
    AssertEq("as many as the base: stock robots", equal, 100100);
    AssertEq("one over: 112% health, 105% damage", over, 112105);
    AssertEq("four under: 52% health, 80% damage", under, 52080);
    AssertEq("x10 at the base: 250% health, 125% damage", equalX10, 250125);
    AssertEq("x10 and one over: both", overX10, 280131);
    AssertEq("the health cap holds", capped, 200125);
    AssertEq("renown_robot_scale 0: stock robots", off, 100100);
    AssertEq("an Escort scales as a Mission does", escort, 280131);
    AssertEq("a Gauntlet scales as a Mission does", gauntlet, 280131);
    AssertEq("stopping gives TF2 its values back", reset, 100100);
    AssertFalse("no Invasion: hits are left alone", stockChanged);
    AssertTrue("Invasion: a hit on a RED bot counts for half at 200% health", RenownExpNear(onBot, 50.0));
    AssertTrue("Invasion: a RED bot hits for half more at 150% damage", RenownExpNear(byBot, 150.0));
}
