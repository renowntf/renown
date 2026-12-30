#if defined _RENOWN_API_OUTAGE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_API_OUTAGE_TESTS_INCLUDED

// Unit tests of the API restart grace (http.inc, #265): what counts as a
// restart, quiet tries while it may be a deploy, one log line after it.
public void RenownTest_ApiOutage()
{
    AssertTrue("no answer is a restart", IsRenownApiRestartStatus(0, false));
    AssertTrue("500 is", IsRenownApiRestartStatus(500, true));
    AssertTrue("502 is", IsRenownApiRestartStatus(502, false));
    AssertTrue("503 is", IsRenownApiRestartStatus(503, false));
    AssertTrue("504 is", IsRenownApiRestartStatus(504, false));
    AssertTrue("the proxy's plain 404 is", IsRenownApiRestartStatus(404, false));
    AssertFalse("the API's own 404 is not", IsRenownApiRestartStatus(404, true));
    AssertFalse("400 is not", IsRenownApiRestartStatus(400, true));
    AssertFalse("401 is not", IsRenownApiRestartStatus(401, false));

    RenownApiOutage outage;
    int now = 1800000000;
    AssertEq("the first failure is quiet", NoteRenownApiFailure(outage, now), 0);
    AssertTrue("and in the grace", IsRenownApiInGrace(outage, now));
    AssertTrue("tried again in 2 s", GetRenownApiRetryDelay(outage) == 2.0);
    NoteRenownApiFailure(outage, now + 2);
    AssertTrue("then 4 s", GetRenownApiRetryDelay(outage) == 4.0);
    NoteRenownApiFailure(outage, now + 6);
    NoteRenownApiFailure(outage, now + 14);
    NoteRenownApiFailure(outage, now + 30);
    AssertEq("quiet at 59 s", NoteRenownApiFailure(outage, now + 59), 0);
    AssertTrue("tries wait 30 s at most", GetRenownApiRetryDelay(outage) == 30.0);
    AssertEq("logged once it outlasts the grace", NoteRenownApiFailure(outage, now + 61), 61);
    AssertEq("and only once", NoteRenownApiFailure(outage, now + 90), 0);
    AssertFalse("past the grace", IsRenownApiInGrace(outage, now + 90));
    AssertEq("the answer says how long it was out", NoteRenownApiAnswer(outage, now + 95), 95);
    AssertFalse("then no outage", IsRenownApiInGrace(outage, now + 95));

    NoteRenownApiFailure(outage, now + 100);
    AssertEq("a quiet outage ends quietly", NoteRenownApiAnswer(outage, now + 110), 0);

    NoteRenownApiFailure(outage, now + 200);
    AssertEq("a failure long after the last one", NoteRenownApiFailure(outage, now + 400), 0);
    AssertTrue("starts a new grace", IsRenownApiInGrace(outage, now + 400));
    AssertEq("from its own time", GetRenownApiOutageSeconds(outage, now + 410), 10);
    CheckRenownTimedRunSend(now);
}

// A finished run waits for the API (timer_api_send.inc, #487): it goes again
// while the API still takes it, 5 minutes after the finish at most.
void CheckRenownTimedRunSend(int finishedAt)
{
    RenownApiOutage outage;
    int sentAt = finishedAt;
    int tries = 1;
    while (tries < 50)
    {
        NoteRenownApiFailure(outage, sentAt);
        float delay = GetRenownTimerResendDelay(outage, finishedAt, sentAt);
        if (delay < 0.0)
        {
            break;
        }
        AssertTrue("a run waits before it goes again", delay >= 2.0);
        sentAt += RoundToCeil(delay);
        tries++;
    }
    AssertTrue("a run goes again more than once", tries > 5);
    AssertTrue("and gives up in the end", tries < 50);
    AssertTrue("it is tried for more than 4 minutes", sentAt - finishedAt >= 240);
    // A try takes up to 15 s.
    AssertTrue("the last try ends before the API's 5 minutes", sentAt - finishedAt + 15 < 300);
}
