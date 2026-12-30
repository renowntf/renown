// Timed missions: the rows of the !splits and !top panels. TF2 cuts a panel
// short after about 500 bytes, Back and Exit first, so a panel that would be
// longer gets short rows, and the newest waves when even those are too many.
// The console answer always has everything. Included from timer.inc.

// The blank lines, "8. Back" and "0. Exit" around the rows.
#define RENOWN_TIMER_PANEL_FRAME 32
// The line that says which waves were left out.
#define RENOWN_TIMER_PANEL_NOTE 48
#define RENOWN_TIMER_TOP_ROWS 10
#define RENOWN_TIMER_ROW_BYTES 192

// The bytes left for rows between a heading and a last line.
int GetRenownTimerPanelRoom(const char[] heading, const char[] last)
{
    return RENOWN_MENU_MAX_BYTES - RENOWN_TIMER_PANEL_FRAME - strlen(heading) - strlen(last);
}

// One wave of !splits. A time below 0 is unknown.
void FormatRenownTimerSplitRow(char[] line, int maxlen, int wave, int mineMs, int recordMs, bool brief)
{
    char mine[24], theirs[24], delta[24];
    if (mineMs >= 0)
    {
        FormatRenownRunTime(mineMs, mine, sizeof(mine));
    }
    else
    {
        strcopy(mine, sizeof(mine), "no time");
    }
    if (recordMs < 0)
    {
        FormatEx(line, maxlen, brief ? "%d. %s" : "Wave %d: %s", wave, mine);
        return;
    }
    FormatRenownRunTime(recordMs, theirs, sizeof(theirs));
    if (mineMs < 0)
    {
        FormatEx(line, maxlen, brief ? "%d. %s, WR %s" : "Wave %d: %s  WR %s", wave, mine, theirs);
        return;
    }
    FormatRenownTimeDelta(mineMs - recordMs, delta, sizeof(delta));
    if (brief)
    {
        FormatEx(line, maxlen, "%d. %s (%s)", wave, mine, delta);
        return;
    }
    FormatEx(line, maxlen, "Wave %d: %s  WR %s (%s)", wave, mine, theirs, delta);
}

// The time at a place in a list, or -1 past its end.
int GetRenownTimerSplitAt(const int[] splits, int count, int index)
{
    return index < count ? splits[index] : -1;
}

// Which rows of !splits fit in this many bytes: short ones or not, and the
// first one shown.
int PickRenownTimerSplitRows(int startWave, const int[] splits, int splitCount, const int[] recordSplits, int recordCount, int rows, int room, bool &brief)
{
    char line[RENOWN_TIMER_ROW_BYTES];
    int bytes = 0;
    brief = false;
    for (int index = 0; index < rows; index++)
    {
        FormatRenownTimerSplitRow(line, sizeof(line), startWave + index, GetRenownTimerSplitAt(splits, splitCount, index), GetRenownTimerSplitAt(recordSplits, recordCount, index), false);
        bytes += strlen(line) + 1;
    }
    if (bytes <= room)
    {
        return 0;
    }
    brief = true;
    bytes = 0;
    int first = rows;
    // From the last wave back, for as long as they fit with the note.
    int noted = rows;
    for (int index = rows - 1; index >= 0; index--)
    {
        FormatRenownTimerSplitRow(line, sizeof(line), startWave + index, GetRenownTimerSplitAt(splits, splitCount, index), GetRenownTimerSplitAt(recordSplits, recordCount, index), true);
        bytes += strlen(line) + 1;
        if (bytes > room)
        {
            return noted;
        }
        first = index;
        if (bytes + RENOWN_TIMER_PANEL_NOTE <= room)
        {
            noted = index;
        }
    }
    return first;
}

// A short row of !top: the time and the first merc, "+3" for the others.
// The name gets what is left of the row's share of the panel.
stock void FormatRenownTimerTopRow(char[] line, int maxlen, int place, const char[] time, const char[] lead, int others, int share)
{
    char start[40], more[8], name[RENOWN_MENU_NAME_BYTES + 4];
    FormatEx(start, sizeof(start), "%d. %s ", place, time);
    if (others > 0)
    {
        FormatEx(more, sizeof(more), " +%d", others);
    }
    int left = share - 1 - strlen(start) - strlen(more);
    int bytes = left < RENOWN_MENU_NAME_BYTES ? left : RENOWN_MENU_NAME_BYTES;
    CutRenownMenuName(lead, name, sizeof(name), RENOWN_MENU_NAME_CHARS, bytes > 0 ? bytes : 0);
    FormatEx(line, maxlen, "%s%s%s", start, name, more);
}

#if defined RENOWN_TESTS
void TestRenownTimerRows()
{
    char line[RENOWN_TIMER_ROW_BYTES];
    FormatRenownTimerSplitRow(line, sizeof(line), 3, 754567, 744567, false);
    AssertStrEq("a full split row", line, "Wave 3: 12:34.567  WR 12:24.567 (+0:10.000)");
    FormatRenownTimerSplitRow(line, sizeof(line), 3, 754567, 744567, true);
    AssertStrEq("a short split row", line, "3. 12:34.567 (+0:10.000)");
    FormatRenownTimerSplitRow(line, sizeof(line), 3, -1, 744567, true);
    AssertStrEq("a short row without a time", line, "3. no time, WR 12:24.567");
    FormatRenownTimerSplitRow(line, sizeof(line), 3, 754567, -1, false);
    AssertStrEq("a row without a record", line, "Wave 3: 12:34.567");

    int splits[30], records[30];
    for (int index = 0; index < sizeof(splits); index++)
    {
        splits[index] = 754567;
        records[index] = 744567;
    }
    bool brief;
    AssertEq("few waves are all shown", PickRenownTimerSplitRows(1, splits, 5, records, 5, 5, 300, brief), 0);
    AssertFalse("few waves keep full rows", brief);
    AssertEq("nine waves are all shown", PickRenownTimerSplitRows(1, splits, 9, records, 9, 9, 300, brief), 0);
    AssertTrue("nine waves get short rows", brief);
    int first = PickRenownTimerSplitRows(1, splits, 30, records, 30, 30, 300, brief);
    int bytes = RENOWN_TIMER_PANEL_NOTE;
    for (int index = first; index < 30; index++)
    {
        FormatRenownTimerSplitRow(line, sizeof(line), index + 1, splits[index], records[index], true);
        bytes += strlen(line) + 1;
    }
    AssertTrue("a long run shows its last waves", first > 0 && first < 30);
    AssertTrue("a long run fits with its note", bytes <= 300);

    FormatRenownTimerTopRow(line, sizeof(line), 10, "12:34.567", "Bartholomew the Great", 3, 32);
    AssertStrEq("a short top row cuts the name", line, "10. 12:34.567 Bartholomew th +3");
    AssertEq("a short top row keeps to its share", strlen(line), 31);
    FormatRenownTimerTopRow(line, sizeof(line), 1, "2:10.004", "Ada", 0, 32);
    AssertStrEq("a short top row of one merc", line, "1. 2:10.004 Ada");
}
#endif
