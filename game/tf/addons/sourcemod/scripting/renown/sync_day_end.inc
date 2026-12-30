#if defined _RENOWN_SYNC_DAY_END_INCLUDED
    #endinput
#endif
#define _RENOWN_SYNC_DAY_END_INCLUDED

// The last sync of the UTC day (#888). The API puts play in the day its sync
// arrives, and the regular sync goes out every two minutes: a wave cleared
// just before midnight would punch the next day's daily duty and count for
// the next day's orders. So every merc is synced once more, a few seconds
// before the day ends. The two-minute timer goes on as it was.
// Included from sync.inc.

// Seconds before 00:00 UTC the sync goes out.
#define RENOWN_DAY_END_LEAD 10
// The timer is set with this many seconds of the day left, or fewer: more
// than the 120 seconds between two regular syncs, so one of them always sets
// it, and near enough for the game's clock to be right.
#define RENOWN_DAY_END_WINDOW 140
#define RENOWN_DAY_SECONDS 86400

Handle g_RenownDayEndTimer;

// Seconds from `now` (Unix time) to the day's last sync. 0 when it is not
// time to set the timer, or too late.
int GetRenownDayEndDelay(int now)
{
    int left = RENOWN_DAY_SECONDS - now % RENOWN_DAY_SECONDS;
    if (left > RENOWN_DAY_END_WINDOW || left <= RENOWN_DAY_END_LEAD)
    {
        return 0;
    }
    return left - RENOWN_DAY_END_LEAD;
}

// From every regular sync, at plugin start and at map start. A timer that is
// set stays the only one.
void StartRenownDayEndTimer(int now)
{
    int delay = GetRenownDayEndDelay(now);
    if (delay > 0 && g_RenownDayEndTimer == null)
    {
        g_RenownDayEndTimer = CreateTimer(float(delay), Timer_RenownDayEnd, _, TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownDayEndTimer()
{
    if (g_RenownDayEndTimer != null)
    {
        KillTimer(g_RenownDayEndTimer);
        g_RenownDayEndTimer = null;
    }
}

// A map change closed the timer already.
void ForgetRenownDayEndTimer()
{
    g_RenownDayEndTimer = null;
}

public Action Timer_RenownDayEnd(Handle timer)
{
    g_RenownDayEndTimer = null;
    int sent = SyncRenownDayEnd();
    if (sent > 0)
    {
        LogMessage("Renown synced %d mercs before the UTC day ends", sent);
    }
    return Plugin_Stop;
}

// How many mercs were synced: none while progress is paused (cheats_guard.inc).
int SyncRenownDayEnd()
{
    if (IsRenownProgressPaused(0))
    {
        return 0;
    }
    int sent = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            SavePlayerState(client);
            SyncPlayer(client);
            sent++;
        }
    }
    return sent;
}

#if defined RENOWN_TESTS
// Run by RunRenownContractStoreTests (contracts_saved_tests.inc).
public void RenownTest_SyncDayEnd()
{
    // 00:00 UTC on some day.
    int midnight = 20000 * RENOWN_DAY_SECONDS;
    AssertEq("140 s left: in 130 s", GetRenownDayEndDelay(midnight - 140), 130);
    AssertEq("120 s left: in 110 s", GetRenownDayEndDelay(midnight - 120), 110);
    AssertEq("11 s left: in 1 s", GetRenownDayEndDelay(midnight - 11), 1);
    AssertEq("10 s left: too late", GetRenownDayEndDelay(midnight - 10), 0);
    AssertEq("141 s left: not yet", GetRenownDayEndDelay(midnight - 141), 0);
    AssertEq("at midnight: not yet", GetRenownDayEndDelay(midnight), 0);
    AssertEq("at noon: not yet", GetRenownDayEndDelay(midnight + RENOWN_DAY_SECONDS / 2), 0);

    // Whenever the two-minute syncs run, one of them sets the timer.
    int missed = 0;
    for (int offset = 0; offset < 120; offset++)
    {
        bool armed = false;
        for (int tick = midnight - 600 + offset; tick < midnight; tick += 120)
        {
            armed = armed || GetRenownDayEndDelay(tick) > 0;
        }
        if (!armed)
        {
            missed++;
        }
    }
    AssertEq("no day ends without its sync", missed, 0);

    // The timer of this server is kept apart and put back.
    Handle savedTimer = g_RenownDayEndTimer;
    g_RenownDayEndTimer = null;
    StartRenownDayEndTimer(midnight - 600);
    bool early = g_RenownDayEndTimer != null;
    StartRenownDayEndTimer(midnight - 135);
    Handle first = g_RenownDayEndTimer;
    StartRenownDayEndTimer(midnight - 15);
    bool same = first != null && g_RenownDayEndTimer == first;
    StopRenownDayEndTimer();
    bool stopped = g_RenownDayEndTimer == null;
    g_RenownDayEndTimer = savedTimer;

    int merc = CreateRenownExpTestMerc("Day End");
    bool savedPaused = g_RenownProgressPaused;
    g_RenownProgressPaused = true;
    int paused = SyncRenownDayEnd();
    g_RenownProgressPaused = false;
    int sent = SyncRenownDayEnd();
    g_RenownProgressPaused = savedPaused;
    DropRenownExpTestMerc(merc);

    AssertFalse("ten minutes before midnight sets no timer", early);
    AssertTrue("the next sync keeps the timer that is set", same);
    AssertTrue("a stopped timer is gone", stopped);
    AssertTrue("a stand-in merc", merc > 0);
    AssertEq("paused progress sends nobody", paused, 0);
    AssertTrue("else the merc is sent", sent >= 1);
}
#endif
