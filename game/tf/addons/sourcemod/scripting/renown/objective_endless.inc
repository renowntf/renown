#if defined _RENOWN_OBJECTIVE_ENDLESS_INCLUDED
    #endinput
#endif
#define _RENOWN_OBJECTIVE_ENDLESS_INCLUDED

// A Raid and an Escort play endless, like an Expedition (#161). A cleared
// raid or escort pays its reward and a timed-out one pays nothing; either
// way the robots keep coming, nothing restarts, and a new raid or escort
// starts a few seconds later. The run ends only when the map changes or the
// mercs leave, as an Expedition does.

#define RENOWN_OBJECTIVE_AGAIN_DELAY 10

int g_RenownObjectiveAgainSerial;

// The headline of a won or lost objective: what comes next on its last
// line, a new one when the run is endless, else the one-mission line.
void FormatRenownObjectiveEnd(char[] buffer, int maxlen, bool endless, const char[] headline, const char[] objective, const char[] oneMission)
{
    if (endless)
    {
        FormatEx(buffer, maxlen, "%s\nA new %s starts in %d s", headline, objective, RENOWN_OBJECTIVE_AGAIN_DELAY);
        return;
    }
    FormatEx(buffer, maxlen, "%s\n%s", headline, oneMission);
}

void ShowRenownObjectiveEnd(const char[] headline, const char[] objective, const char[] oneMission)
{
    char text[192];
    FormatRenownObjectiveEnd(text, sizeof(text), IsRenownEndlessRun(), headline, objective, oneMission);
    ShowRenownAnnouncement(text);
}

// After a raid or an escort is won or lost and stopped. True when the run
// is endless and a new one is on its way; false when the caller ends the
// run.
bool RepeatRenownRunObjective(const char[] objective, const char[] reason)
{
    if (!IsRenownEndlessRun())
    {
        return false;
    }
    g_RenownObjectiveAgainSerial++;
    LogMessage("Renown %s on %s: %s. Endless, the next %s starts in %d s", objective, g_CurrentMap, reason, objective, RENOWN_OBJECTIVE_AGAIN_DELAY);
    RenownTrace("objective_again", "objective=%s reason=%s", objective, reason);
    CreateTimer(float(RENOWN_OBJECTIVE_AGAIN_DELAY), Timer_RenownObjectiveAgain, g_RenownObjectiveAgainSerial, TIMER_FLAG_NO_MAPCHANGE);
    return true;
}

// A wave that ended in between starts its own objective with the next one
// (run_objective.inc), so this one only starts while the wave still runs.
public Action Timer_RenownObjectiveAgain(Handle timer, any serial)
{
    if (serial != g_RenownObjectiveAgainSerial || !IsRenownEndlessRun() || GameRules_GetRoundState() != RoundState_RoundRunning)
    {
        return Plugin_Stop;
    }
    if (!StartRenownRunObjective())
    {
        LogMessage("Renown objective on %s: the next one could not start now; it starts with the next wave", g_CurrentMap);
    }
    return Plugin_Stop;
}
