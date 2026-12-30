#if defined _RENOWN_TIMER_PANEL_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_PANEL_TESTS_INCLUDED

// The texts of the run timer (timer_panel_text.inc, side_panel.inc,
// renowntf/renown#339): unit tests (RENOWN_TESTS builds only), called from
// RenownTest_TimerLoss. Included from timer.inc.

#if defined RENOWN_TESTS
void TestRenownTimerPanel()
{
    TestRenownTimerCenter();
    TestRenownTimerBlock();
    TestRenownTimerStars();
    TestRenownSidePanel();
    TestRenownTracked();
    TestRenownTimerRows();
}

void TestRenownTimerCenter()
{
    char text[160];
    RenownTimerView view;
    view.state = RENOWN_CLOCK_RUNNING;
    view.wave = 5;
    view.waveMs = 65123;
    view.runMs = 754567;
    view.timed = true;
    FormatRenownTimerCenter(view, text, sizeof(text));
    AssertStrEq("the clock shows the run and the wave in it", text, "12:34.567 (+1:05.123)\n[Wave 5]");

    view.state = RENOWN_CLOCK_WON;
    view.waveBest = 69373;
    FormatRenownTimerCenter(view, text, sizeof(text));
    AssertStrEq("a faster wave says by how much", text, "12:34.567 (+1:05.123)\n[Wave 5 done, 0:04.250 faster]");
    view.waveBest = 65000;
    FormatRenownTimerState(view, text, sizeof(text));
    AssertStrEq("a slower wave says by how much", text, "Wave 5 done, 0:00.123 slower");
    view.waveBest = 0;
    FormatRenownTimerState(view, text, sizeof(text));
    AssertStrEq("a wave without a best is a first time", text, "Wave 5 done, first time");
    view.waveBest = -1;
    FormatRenownTimerState(view, text, sizeof(text));
    AssertStrEq("an unknown best is not compared", text, "Wave 5 done");

    view.state = RENOWN_CLOCK_LOST;
    FormatRenownTimerState(view, text, sizeof(text));
    AssertStrEq("a lost wave", text, "Wave 5 lost");

    view.state = RENOWN_CLOCK_FINISHED;
    view.runBest = 754567;
    FormatRenownTimerState(view, text, sizeof(text));
    AssertStrEq("a finished mission compares with the best run", text, "Mission done, same time");
    view.timed = false;
    FormatRenownTimerState(view, text, sizeof(text));
    AssertStrEq("a mission joined in the middle is not compared", text, "Mission done");

    view.state = RENOWN_CLOCK_SETUP;
    FormatRenownTimerCenter(view, text, sizeof(text));
    AssertStrEq("a break shows the won waves", text, "12:34.567\n[Setup]");
}

void TestRenownTimerBlock()
{
    char text[256], line[64], name[MAX_NAME_LENGTH];
    int limits[RENOWN_STAR_TIMES] = { 120, 161, 200, 260 };
    FormatRenownTimerBlock("Wave 5", RENOWN_STANDING_RANKED, true, limits, 151250, 130004, "Ada", 121000, true, text, sizeof(text));
    AssertStrEq("a block has the stars, the best and the record", text, "Wave 5  ★★★★ 2:41\nPR  2:31.250 (-0:30.250)\nWR  2:10.004 (-0:09.004)  Ada\n");
    FormatRenownTimerBlock("Mission", RENOWN_STANDING_UNRANKED, false, limits, 0, -1, "", 0, false, text, sizeof(text));
    AssertStrEq("an unranked run, no star times, an unknown record", text, "Mission (unranked)  no star times\nPR  none yet\n");

    FormatRenownRecordLine("WR", 130004, "", 131004, true, line, sizeof(line));
    AssertStrEq("past the record", line, "WR  2:10.004 (+0:01.000)");
    FormatRenownRecordLine("WR", 130004, "Ada", 131004, false, line, sizeof(line));
    AssertStrEq("no countdown in a break", line, "WR  2:10.004  Ada");
    FormatRenownRecordLine("WR", 4530004, "Abcdefghijklmnopqrst", 131004, true, line, sizeof(line));
    AssertStrEq("a holder that does not fit is left out", line, "WR  1:15:30.004 (-1:13:19.000)");

    strcopy(name, sizeof(name), "Abcdefghijklmnopqrstuvw");
    FitRenownTimerHolder(name);
    AssertEq("a long holder is cut", strlen(name), RENOWN_HOLDER_BYTES);
    strcopy(name, sizeof(name), "Abcdefghijklmnopqrs★★");
    FitRenownTimerHolder(name);
    AssertStrEq("a holder is never cut inside a letter", name, "Abcdefghijklmnopqrs");
}

void TestRenownTimerStars()
{
    char text[64];
    int limits[RENOWN_STAR_TIMES] = { 120, 161, 200, 3700 };
    AssertEq("a time at the limit keeps its stars", GetRenownTimerStars(120999, limits), 5);
    AssertEq("a second past the limit costs a star", GetRenownTimerStars(121000, limits), 4);
    AssertEq("one star has no limit", GetRenownTimerStars(3701000, limits), 1);
    FormatRenownTimerStars(0, limits, text, sizeof(text));
    AssertStrEq("five stars and their limit", text, "★★★★★ 2:00");
    FormatRenownTimerStars(201000, limits, text, sizeof(text));
    AssertStrEq("a limit past an hour", text, "★★ 1:01:40");
    FormatRenownTimerStars(3701000, limits, text, sizeof(text));
    AssertStrEq("one star shows no limit", text, "★");
    AssertTrue("a wave star is lost", IsRenownTimerStarLost(55, 45));
    AssertTrue("a mission star is lost", IsRenownTimerStarLost(55, 54));
    AssertFalse("the same stars are no loss", IsRenownTimerStarLost(54, 54));
    AssertFalse("a new wave gets its stars back", IsRenownTimerStarLost(24, 54));
    AssertFalse("the first look is no loss", IsRenownTimerStarLost(0, 55));
}

void TestRenownSidePanel()
{
    char text[512], run[256], mission[160], notice[256];
    JoinRenownSidePanel("Hello", "", text, sizeof(text));
    AssertStrEq("a notice alone", text, "Hello");
    JoinRenownSidePanel("Hello", "Wave 5", text, sizeof(text));
    AssertStrEq("a notice over the timer", text, "Hello\n \nWave 5");
    JoinRenownSidePanel("50% done", "", text, sizeof(text));
    AssertStrEq("the panel has no percent sign", text, "50 percent done");
    for (int index = 0; index < 250; index++)
    {
        notice[index] = 'a';
    }
    notice[250] = '\0';
    JoinRenownSidePanel(notice, "Wave 5", text, sizeof(text));
    AssertEq("a notice that fills the panel stands alone", strlen(text), 250);
    StrCat(notice, sizeof(notice), "a★");
    ClipRenownSideText(notice, RENOWN_SIDE_PANEL_BYTES);
    AssertEq("a text is never cut inside a letter", strlen(notice), 251);

    // The longest panel there is: long times, long names, five stars.
    int limits[RENOWN_STAR_TIMES] = { 14000, 14100, 14200, 14300 };
    FormatRenownTimerBlock("Wave 10", RENOWN_STANDING_RANKED, true, limits, 754567, 754567, "Abcdefghijklmnopqrst", 1000, true, run, sizeof(run));
    FormatRenownTimerBlock("Mission", RENOWN_STANDING_UNRANKED, true, limits, 14399999, 14399999, "Abcdefghijklmnopqrst", 1000, true, mission, sizeof(mission));
    Format(run, sizeof(run), "%s \n%s", run, mission);
    AssertTrue("the longest panel fits in one message", strlen(run) <= RENOWN_SIDE_PANEL_BYTES);
}
#endif
