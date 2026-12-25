#if defined _RENOWN_TIMER_PANEL_TEXT_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_PANEL_TEXT_INCLUDED

// The texts of the run timer, with no game state (renowntf/renown#339): the
// clock in the center box and the wave and mission in the right side panel.
// The same layout as Titan's MvM timer. Included from timer.inc.
//
//   center        12:34.567 (+1:05.123)
//                 [Wave 5]
//
//   side panel    Wave 5  ★★★★ 2:41
//                 PR  2:31.250 (-1:26.127)
//                 WR  2:10.004 (-1:04.881)  Ada, Ben
//
//                 Mission  ★★★★★ 36:00
//                 PR  31:12.500 (-18:37.933)
//                 WR  none yet

// What the clock shows.
#define RENOWN_CLOCK_RUNNING 0
#define RENOWN_CLOCK_WON 1
#define RENOWN_CLOCK_FINISHED 2
#define RENOWN_CLOCK_LOST 3
#define RENOWN_CLOCK_SETUP 4

// Whether a merc's run counts, as the mission's title says it.
#define RENOWN_STANDING_RANKED 0
#define RENOWN_STANDING_UNRANKED 1
#define RENOWN_STANDING_INVALID 2

// The slowest seconds that still earn 5, 4, 3 and 2 stars.
#define RENOWN_STAR_TIMES 4
// Bytes of a holder's name, and of the record line it has to fit in.
#define RENOWN_HOLDER_BYTES 20
#define RENOWN_RECORD_LINE_BYTES 46

// The clock at one moment, in milliseconds. A best is 0 when the merc has
// none yet and -1 when the records did not answer.
enum struct RenownTimerView
{
    int state;
    int wave;
    int waveMs;
    // The won waves, and the one that runs.
    int runMs;
    int waveBest;
    int runBest;
    // Whether the whole run is on this clock.
    bool timed;
}

// "0:04.250 faster" for a final time against a best; empty when unknown.
void FormatRenownTimerAgainst(int ms, int best, char[] buffer, int maxlen)
{
    if (best < 0)
    {
        buffer[0] = '\0';
        return;
    }
    if (best == 0)
    {
        strcopy(buffer, maxlen, "first time");
        return;
    }
    if (ms == best)
    {
        strcopy(buffer, maxlen, "same time");
        return;
    }
    char apart[24];
    FormatRenownRunTime(ms > best ? ms - best : best - ms, apart, sizeof(apart));
    FormatEx(buffer, maxlen, "%s %s", apart, ms > best ? "slower" : "faster");
}

// What goes on: "Setup", "Wave 5", "Wave 5 done, 0:04.250 faster".
void FormatRenownTimerState(RenownTimerView view, char[] buffer, int maxlen)
{
    char against[40];
    switch (view.state)
    {
        case RENOWN_CLOCK_SETUP:
        {
            strcopy(buffer, maxlen, "Setup");
            return;
        }
        case RENOWN_CLOCK_RUNNING:
        {
            FormatEx(buffer, maxlen, "Wave %d", view.wave);
            return;
        }
        case RENOWN_CLOCK_LOST:
        {
            FormatEx(buffer, maxlen, "Wave %d lost", view.wave);
            return;
        }
        case RENOWN_CLOCK_FINISHED:
        {
            // Only a run timed from its first wave compares with a best.
            FormatRenownTimerAgainst(view.runMs, view.timed ? view.runBest : -1, against, sizeof(against));
            strcopy(buffer, maxlen, "Mission done");
        }
        default:
        {
            FormatRenownTimerAgainst(view.waveMs, view.waveBest, against, sizeof(against));
            FormatEx(buffer, maxlen, "Wave %d done", view.wave);
        }
    }
    if (against[0] != '\0')
    {
        Format(buffer, maxlen, "%s, %s", buffer, against);
    }
}

// The center box, always two lines: the run with the wave in it, over what
// goes on. A break has the run alone.
void FormatRenownTimerCenter(RenownTimerView view, char[] buffer, int maxlen)
{
    char run[24], wave[24], what[64];
    FormatRenownRunTime(view.runMs, run, sizeof(run));
    FormatRenownTimerState(view, what, sizeof(what));
    if (view.state == RENOWN_CLOCK_SETUP)
    {
        FormatEx(buffer, maxlen, "%s\n[%s]", run, what);
        return;
    }
    FormatRenownRunTime(view.waveMs, wave, sizeof(wave));
    FormatEx(buffer, maxlen, "%s (+%s)\n[%s]", run, wave, what);
}

// A name for one line of the panel: no line breaks, not too long, and never
// half of a UTF-8 letter.
void FitRenownTimerHolder(char[] name)
{
    for (int index = 0; name[index] != '\0'; index++)
    {
        if (name[index] > 0 && name[index] < ' ')
        {
            name[index] = ' ';
        }
    }
    TrimString(name);
    if (strlen(name) <= RENOWN_HOLDER_BYTES)
    {
        return;
    }
    int end = RENOWN_HOLDER_BYTES;
    while (end > 0 && (name[end] & 0xC0) == 0x80)
    {
        end--;
    }
    name[end] = '\0';
    TrimString(name);
}

// "PR  2:31.250 (-1:26.127)": a best, and while a wave runs what is left to
// beat it. A holder that does not fit is left out.
void FormatRenownRecordLine(const char[] label, int best, const char[] holder, int ms, bool counting, char[] buffer, int maxlen)
{
    if (best <= 0)
    {
        FormatEx(buffer, maxlen, "%s  none yet", label);
        return;
    }
    char time[24];
    FormatRenownRunTime(best, time, sizeof(time));
    FormatEx(buffer, maxlen, "%s  %s", label, time);
    if (counting)
    {
        FormatRenownRunTime(ms > best ? ms - best : best - ms, time, sizeof(time));
        Format(buffer, maxlen, "%s (%s%s)", buffer, ms > best ? "+" : "-", time);
    }
    if (holder[0] != '\0' && strlen(buffer) + 2 + strlen(holder) <= RENOWN_RECORD_LINE_BYTES)
    {
        Format(buffer, maxlen, "%s  %s", buffer, holder);
    }
}

// The stars a time of `ms` earns. Whole seconds, as the wave's own star
// times count (wave_pars.inc).
int GetRenownTimerStars(int ms, const int limits[RENOWN_STAR_TIMES])
{
    for (int index = 0; index < RENOWN_STAR_TIMES; index++)
    {
        if (ms / 1000 <= limits[index])
        {
            return 5 - index;
        }
    }
    return 1;
}

// "★★★★ 2:41": the stars the clock still has and the last second it keeps
// them. One star has no limit. Only full stars: the panel's font has no
// empty one.
void FormatRenownTimerStars(int ms, const int limits[RENOWN_STAR_TIMES], char[] buffer, int maxlen)
{
    int stars = GetRenownTimerStars(ms, limits);
    buffer[0] = '\0';
    for (int index = 0; index < stars; index++)
    {
        StrCat(buffer, maxlen, "★");
    }
    if (stars <= 1)
    {
        return;
    }
    int limit = limits[5 - stars];
    if (limit >= 3600)
    {
        Format(buffer, maxlen, "%s %d:%02d:%02d", buffer, limit / 3600, limit / 60 % 60, limit % 60);
        return;
    }
    Format(buffer, maxlen, "%s %d:%02d", buffer, limit / 60, limit % 60);
}

// The wave's or the mission's lines in the side panel. A best or record of
// -1 is not known, and its line is left out.
void FormatRenownTimerBlock(const char[] title, int standing, bool known, const int limits[RENOWN_STAR_TIMES], int best, int record, const char[] holder, int ms, bool counting, char[] buffer, int maxlen)
{
    static const char marks[][] = { "", " (unranked)", " (invalid)" };
    char line[64];
    strcopy(line, sizeof(line), "no star times");
    if (known)
    {
        FormatRenownTimerStars(ms, limits, line, sizeof(line));
    }
    FormatEx(buffer, maxlen, "%s%s  %s\n", title, marks[standing], line);
    if (best >= 0)
    {
        FormatRenownRecordLine("PR", best, "", ms, counting, line, sizeof(line));
        Format(buffer, maxlen, "%s%s\n", buffer, line);
    }
    if (record >= 0)
    {
        FormatRenownRecordLine("WR", record, holder, ms, counting, line, sizeof(line));
        Format(buffer, maxlen, "%s%s\n", buffer, line);
    }
}

// The stars of the wave and the mission as one number: 54 is five for the
// wave and four for the mission. 0 for one without star times.
int PackRenownTimerStars(int waveStars, int missionStars)
{
    return waveStars * 10 + missionStars;
}

// Whether one of them lost a star since, and neither got one back.
bool IsRenownTimerStarLost(int before, int now)
{
    return now != before && now / 10 <= before / 10 && now % 10 <= before % 10 && now / 10 > 0 && now % 10 > 0;
}
