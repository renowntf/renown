#if defined _RENOWN_ARROWS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ARROWS_TESTS_INCLUDED

// Unit tests of the arrows (arrows.inc) and of the enemies' outlines
// (robot_outlines.inc). RENOWN_TESTS builds only. Included from
// last_robots.inc; the arrows run in RenownTest_LastRobots, the outlines in
// RenownTest_TeammateGlow.

#if defined RENOWN_TESTS
void CheckRenownArrowSign(const char[] what, float turn, const char[] expected)
{
    char sign[8];
    GetRenownArrowSign(turn, sign, sizeof(sign));
    AssertStrEq(what, sign, expected);
}

void CheckRenownArrows()
{
    // Which way: yaw 0 looks along +x, and +y is to the left.
    AssertTrue("arrows: straight ahead", FloatAbs(GetRenownArrowTurn(0.0, 100.0, 0.0)) < 0.1);
    AssertTrue("arrows: left is above 0", FloatAbs(GetRenownArrowTurn(0.0, 0.0, 100.0) - 90.0) < 0.1);
    AssertTrue("arrows: right is below 0", FloatAbs(GetRenownArrowTurn(0.0, 0.0, -100.0) + 90.0) < 0.1);
    AssertTrue("arrows: the short way round", FloatAbs(GetRenownArrowTurn(170.0, -100.0, -17.63) - 20.0) < 0.1);
    AssertTrue("arrows: the short way back", FloatAbs(GetRenownArrowTurn(-170.0, -100.0, 17.63) + 20.0) < 0.1);
    CheckRenownArrowSign("arrows: ahead", 10.0, "▲");
    CheckRenownArrowSign("arrows: left", 60.0, "◄");
    CheckRenownArrowSign("arrows: right", -60.0, "►");
    CheckRenownArrowSign("arrows: behind, over the left", 170.0, "▼");
    CheckRenownArrowSign("arrows: behind, over the right", -170.0, "▼");

    // Only when it adds something.
    AssertTrue("arrows: far and behind", ShouldShowRenownArrow(180.0, 2000.0, true));
    AssertFalse("arrows: a marked one in view", ShouldShowRenownArrow(10.0, 2000.0, true));
    AssertTrue("arrows: an unmarked one in view", ShouldShowRenownArrow(10.0, 2000.0, false));
    AssertFalse("arrows: close", ShouldShowRenownArrow(180.0, 300.0, false));

    AssertEq("arrows: 2400 units are 45 m", GetRenownArrowMeters(2400.0), 45);
    AssertEq("arrows: the least is 5 m", GetRenownArrowMeters(10.0), 5);
    char line[64];
    FormatRenownArrow(line, sizeof(line), "Robot", 60.0, 2400.0, false);
    AssertStrEq("arrows: the line", line, "◄ Robot · 45 m");
    FormatRenownArrow(line, sizeof(line), "Robot", 0.0, 2400.0, true);
    AssertStrEq("arrows: no line", line, "");

    // Both arrows, with an empty line between.
    char both[RENOWN_ARROWS_LINE];
    float eyes[3], left[3], right[3];
    left[1] = 2400.0;
    right[1] = -2400.0;
    AddRenownArrow(both, sizeof(both), "Point B", eyes, 0.0, left, true);
    AddRenownArrow(both, sizeof(both), "Robot", eyes, 0.0, right, false);
    AssertStrEq("arrows: the objective, then the robot", both, "◄ Point B · 45 m\n \n► Robot · 45 m");

    // On until the merc turns them off.
    AssertFalse("arrows: no cookie is on", IsRenownArrowsCookieOff(""));
    AssertFalse("arrows: cookie 1 is on", IsRenownArrowsCookieOff("1"));
    AssertTrue("arrows: cookie 0 is off", IsRenownArrowsCookieOff("0"));
    ResetRenownArrowsClient(0);
    AssertTrue("arrows: a new merc has them on", IsRenownArrowsOn(0));
    AssertFalse("arrows: the first toggle turns them off", FlipRenownArrowsChoice(0));
    AssertFalse("arrows: off stays off", IsRenownArrowsOn(0));
    AssertTrue("arrows: the second toggle turns them on", FlipRenownArrowsChoice(0));
    ResetRenownArrowsClient(0);
}

// An outline goes from an enemy and stays on the mercs' side. Tried on the
// RED stand-in of RenownTest_TeammateGlow (one more would take a slot from the
// later suites), which checks the answer once the stand-in is gone: 1 for each
// step that went right, so 31 in all.
int TryRenownRobotOutlines(int merc)
{
    int red = view_as<int>(TFTeam_Red);
    int blue = view_as<int>(TFTeam_Blue);
    int right = 0;
    SetEntProp(merc, Prop_Send, "m_bGlowEnabled", 1);
    // On the mercs' team: left alone.
    right |= HideRenownEnemyOutline(merc, red) ? 0 : 1;
    right |= GetEntProp(merc, Prop_Send, "m_bGlowEnabled") == 1 ? 2 : 0;
    // On the other team: gone, and nothing to do after that.
    right |= HideRenownEnemyOutline(merc, blue) ? 4 : 0;
    right |= GetEntProp(merc, Prop_Send, "m_bGlowEnabled") == 0 ? 8 : 0;
    right |= HideRenownEnemyOutline(merc, blue) ? 0 : 16;
    return right;
}
#endif
