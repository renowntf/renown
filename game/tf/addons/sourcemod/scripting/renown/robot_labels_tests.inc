#if defined _RENOWN_ROBOT_LABELS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_LABELS_TESTS_INCLUDED

// Unit tests of the names over charged robots (robot_labels.inc). RENOWN_TESTS
// builds only. Included from last_robots.inc, run in RenownTest_LastRobots.

#if defined RENOWN_TESTS
void CheckRenownRobotLabelText(const char[] what, RenownTier tier, int traits, int expectedLines, const char[] expected)
{
    char line[96], text[RENOWN_ROBOT_LABELS_TEXT];
    int lines = BuildRenownRobotLabel(tier, traits, text, sizeof(text));
    FormatEx(line, sizeof(line), "robot labels: %s", what);
    AssertStrEq(line, text, expected);
    FormatEx(line, sizeof(line), "robot labels: %s, lines", what);
    AssertEq(line, lines, expectedLines);
}

void CheckRenownRobotLabelNumber(const char[] what, float value, float expected)
{
    AssertTrue(what, FloatAbs(value - expected) < 0.01);
}

void CheckRenownRobotLabels()
{
    int curses = (1 << view_as<int>(Chaos_Vampiric)) | (1 << view_as<int>(Chaos_Ironclad));
    CheckRenownRobotLabelText("a stock robot has none", Tier_Civilian, 0, 0, "");
    CheckRenownRobotLabelText("Overcharged", Tier_Overcharged, 0, 1, "Overcharged");
    CheckRenownRobotLabelText("Australium", Tier_Megacharged, 0, 1, "Australium");
    CheckRenownRobotLabelText("Cursed names its Curses", Tier_Chaos, curses, 2, "Cursed\nVampiric, Ironclad");
    CheckRenownRobotLabelText("Cursed with no Curse yet", Tier_Chaos, 0, 1, "Cursed");
    // The longest two fit.
    int longest = (1 << view_as<int>(Chaos_Regenerating)) | (1 << view_as<int>(Chaos_Kritz));
    CheckRenownRobotLabelText("the longest Curses", Tier_Chaos, longest, 2, "Cursed\nRegenerating, Kritz Bursts");

    // The text grows with the robot, within limits.
    CheckRenownRobotLabelNumber("robot labels: normal size", GetRenownRobotLabelSize(8.0, 1.0), 8.0);
    CheckRenownRobotLabelNumber("robot labels: a giant's size", GetRenownRobotLabelSize(8.0, 1.75), 14.0);
    CheckRenownRobotLabelNumber("robot labels: a tiny one stays readable", GetRenownRobotLabelSize(8.0, 0.5), 6.0);
    CheckRenownRobotLabelNumber("robot labels: a huge one stops growing", GetRenownRobotLabelSize(8.0, 3.0), 16.0);

    // Over the head, at the robot's real height.
    CheckRenownRobotLabelNumber("robot labels: over a normal head", GetRenownRobotLabelHeight(1.0, false, 4.0, 10.0, 1), 87.0);
    CheckRenownRobotLabelNumber("robot labels: over a ducked head", GetRenownRobotLabelHeight(1.0, true, 4.0, 10.0, 1), 67.0);
    CheckRenownRobotLabelNumber("robot labels: over a robot of twice the size", GetRenownRobotLabelHeight(2.0, false, 4.0, 10.0, 1), 169.0);
    CheckRenownRobotLabelNumber("robot labels: a second line lifts the first", GetRenownRobotLabelHeight(1.0, false, 4.0, 10.0, 2), 97.0);

    AssertTrue("robot labels: room for one more", HasRenownRobotLabelRoom(1000, 2048, 400));
    AssertFalse("robot labels: no room near the limit", HasRenownRobotLabelRoom(1648, 2048, 400));
    CheckRenownRobotLabelPool();
}

// The entities, with no robot under them: owners 1 and 2 are only numbers.
void CheckRenownRobotLabelPool()
{
    int savedMax = g_CvarRobotLabelsMax.IntValue;
    int savedReserve = g_CvarRobotLabelsReserve.IntValue;
    KillRenownRobotLabels(false);
    g_RobotLabelsRetryAt = 0.0;

    g_CvarRobotLabelsMax.IntValue = 1;
    g_CvarRobotLabelsReserve.IntValue = 2048;
    AssertEq("robot labels: none when the reserve is not free", TakeRenownRobotLabelSlot(1), -1);
    g_CvarRobotLabelsReserve.IntValue = 0;
    AssertEq("robot labels: the next try waits", TakeRenownRobotLabelSlot(1), -1);
    g_RobotLabelsRetryAt = 0.0;

    int slot = TakeRenownRobotLabelSlot(1);
    AssertTrue("robot labels: one is made", slot != -1);
    if (slot != -1)
    {
        int entity = GetRenownRobotLabelEntity(slot);
        char text[RENOWN_ROBOT_LABELS_TEXT];
        GetEntityClassname(entity, text, sizeof(text));
        AssertStrEq("robot labels: TF2's own text entity", text, RENOWN_ROBOT_LABELS_CLASS);
        SetRenownRobotLabelText(slot, entity, "Cursed\nHexed, Haste");
        GetEntPropString(entity, Prop_Send, "m_szText", text, sizeof(text));
        AssertStrEq("robot labels: TF2 has the two lines", text, "Cursed\nHexed, Haste");
        AssertEq("robot labels: found by its robot", FindRenownRobotLabelSlot(1), slot);
        AssertEq("robot labels: one at once is the most", TakeRenownRobotLabelSlot(2), -1);

        FreeRenownRobotLabelSlot(slot);
        GetEntPropString(entity, Prop_Send, "m_szText", text, sizeof(text));
        AssertStrEq("robot labels: empty once its robot is gone", text, "");
        AssertEq("robot labels: none in use", CountRenownRobotLabels(), 0);
        AssertEq("robot labels: the next robot gets the same slot", TakeRenownRobotLabelSlot(2), slot);
        AssertEq("robot labels: and the same entity", GetRenownRobotLabelEntity(slot), entity);
    }
    KillRenownRobotLabels(false);
    AssertEq("robot labels: all gone", CountRenownRobotLabels(), 0);
    g_CvarRobotLabelsMax.IntValue = savedMax;
    g_CvarRobotLabelsReserve.IntValue = savedReserve;
    g_RobotLabelsRetryAt = 0.0;
}
#endif
