#if defined _RENOWN_TIMER_API_SEND_INCLUDED
    #endinput
#endif
#define _RENOWN_TIMER_API_SEND_INCLUDED

// Timed missions: a finished run is kept and sent again until the API has it
// (#487), also over a map change. It waits like every other call the API does
// not answer (http.inc). A run the API refuses is not sent again.
// Included from timer_api.inc.

// The API refuses a run that finished more than 5 minutes ago (CLOCK_SKEW_MS
// in apps/server/src/routes/timer.ts). The last try starts this many seconds
// after the finish: it takes up to 15 s, and two clocks differ a little.
#define RENOWN_TIMER_SEND_SECONDS 270

// Seconds until a run that did not reach the API goes again, or -1 once it
// would be too late.
stock float GetRenownTimerResendDelay(RenownApiOutage outage, int finishedAt, int now)
{
    float delay = GetRenownApiRetryDelay(outage);
    return now + RoundToCeil(delay) > finishedAt + RENOWN_TIMER_SEND_SECONDS ? -1.0 : delay;
}

#if defined _ripext_included_
RenownApiOutage g_TimerSendOutage;

// Sends the run that finished now. Takes over body and deletes it once the
// run is saved, refused or too old.
void StartRenownTimedRunSend(JSONObject body)
{
    DataPack run = new DataPack();
    run.WriteCell(g_TimerFinishSerial);
    run.WriteCell(GetTime());
    run.WriteCell(body);
    SendRenownTimedRun(run);
}

void SendRenownTimedRun(DataPack run)
{
    HTTPRequest request = NewRenownTimerRequest("runs");
    if (request == null)
    {
        NoteRenownApiFailure(g_TimerSendOutage, GetTime());
        if (!SendRenownTimedRunLater(run))
        {
            GiveUpRenownTimedRun(run, "this server is not linked to the records");
        }
        return;
    }
    request.SetHeader("Content-Type", "application/json");
    request.Timeout = 15;
    request.Post(GetRenownTimedRunBody(run), OnRenownTimerSubmitResponse, run);
}

JSONObject GetRenownTimedRunBody(DataPack run)
{
    run.Reset();
    run.ReadCell();
    run.ReadCell();
    return view_as<JSONObject>(run.ReadCell());
}

// The finish the run was sent for: g_TimerFinishSerial while no other run
// finished since.
int GetRenownTimedRunSerial(DataPack run)
{
    run.Reset();
    return run.ReadCell();
}

// False when the run is too old to go again.
bool SendRenownTimedRunLater(DataPack run)
{
    run.Reset();
    run.ReadCell();
    int finishedAt = run.ReadCell();
    float delay = GetRenownTimerResendDelay(g_TimerSendOutage, finishedAt, GetTime());
    if (delay < 0.0)
    {
        return false;
    }
    // Not on the map: the last run of a map goes again on the next one.
    CreateTimer(delay, Timer_RenownTimedRunAgain, run);
    return true;
}

public Action Timer_RenownTimedRunAgain(Handle timer, DataPack run)
{
    SendRenownTimedRun(run);
    return Plugin_Stop;
}

void GiveUpRenownTimedRun(DataPack run, const char[] reason)
{
    g_TimerSendOutage.tries = 0;
    LogRenownTimerFailure("run submission", reason);
    if (GetRenownTimedRunSerial(run) == g_TimerFinishSerial)
    {
        RenownChatAll("{error}The records did not save the last run");
    }
    DropRenownTimedRun(run);
}

void DropRenownTimedRun(DataPack run)
{
    JSONObject body = GetRenownTimedRunBody(run);
    delete body;
    delete run;
}

// The API has the run: only one that was sent again is logged.
void NoteRenownTimedRunSaved(DataPack run)
{
    int tries = g_TimerSendOutage.tries + 1;
    NoteRenownApiBack(g_TimerSendOutage, "timed run");
    if (tries > 1)
    {
        char runId[96];
        GetRenownTimedRunBody(run).GetString("runId", runId, sizeof(runId));
        LogMessage("timer: run %s was saved at try %d", runId, tries);
    }
}
#endif
