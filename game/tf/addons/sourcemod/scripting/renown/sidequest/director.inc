#if defined _RENOWN_SQ_DIRECTOR_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_DIRECTOR_INCLUDED

// Random side quests in a plain Expedition (renowntf/renown#190). While the
// wave runs, renown_sidequest_first seconds in and then
// renown_sidequest_gap seconds after each one ends, one comes with
// renown_sidequest_chance percent; one kind is picked at
// random among renown_sidequest_kinds that the map can host now, never the
// kind that came last. Each gets a call-out, a marker, its own clock
// (renown_sidequest_<kind>_seconds) and an XP reward for every merc
// (renown_sidequest_<kind>_xp, at most renown_sidequest_xp_max). Failing one
// costs only its reward; the run goes on. None starts while Renown's own Courier escort walks or its
// extraction is open, and a lost wave stops the one running. A Courier that
// is due waits until the one running is over (escort_flow.inc).

ConVar g_SqCvarEnabled;
ConVar g_SqCvarFirst;
ConVar g_SqCvarGap;
ConVar g_SqCvarChance;
ConVar g_SqCvarKinds;
ConVar g_SqCvarXpMax;
ConVar g_SqCvarSeconds[SQ_KIND_COUNT];
ConVar g_SqCvarXp[SQ_KIND_COUNT];

int g_SqDefaultSeconds[SQ_KIND_COUNT] = {
    240, 150, 120, 150, 150, 90,
    60, 120, 90, 60, 60, 150, 90,
    70, 120, 150, 60, 30, 180, 120
};
// The escort pays renown_escort_xp itself.
int g_SqDefaultXp[SQ_KIND_COUNT] = {
    0, 200, 200, 150, 200, 150,
    200, 250, 250, 150, 200, 200, 150,
    250, 250, 200, 200, 150, 300, 200
};

float g_SqNextAt;
// Kinds that could not start this time, left out of the next pick.
int g_SqSkipBits;

void CreateSqDirectorConVars()
{
    g_SqCvarEnabled = CreateConVar("renown_sidequest", "1", "Expeditions: random side quests, one at a time (0 off)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_SqCvarFirst = CreateConVar("renown_sidequest_first", "60", "Expeditions: seconds into the wave before the first side quest", FCVAR_NOTIFY, true, 0.0);
    g_SqCvarGap = CreateConVar("renown_sidequest_gap", "90", "Expeditions: seconds after a side quest ends before the next", FCVAR_NOTIFY, true, 0.0);
    g_SqCvarChance = CreateConVar("renown_sidequest_chance", "75", "Expeditions: percent chance a side quest comes each time one is due (else the next try is a gap later)", FCVAR_NOTIFY, true, 0.0, true, 100.0);
    g_SqCvarKinds = CreateConVar("renown_sidequest_kinds", "escort,protect,defend,destroy,capture,extract,defuse,nest,tank,sniper,medic,supply,gold,line,giant,magnet,buster,crits,noshop,laststand", "Expeditions: side quest kinds that may come, comma separated (the default is all of them)", FCVAR_NOTIFY);
    g_SqCvarXpMax = CreateConVar("renown_sidequest_xp_max", "500", "Expeditions: most XP one side quest gives a merc, before the playlist's boosts (0 no limit)", FCVAR_NOTIFY, true, 0.0);
    char name[64], value[16], help[160];
    for (int kind = 0; kind < SQ_KIND_COUNT; kind++)
    {
        FormatEx(name, sizeof(name), "renown_sidequest_%s_seconds", g_SqKindIds[kind]);
        IntToString(g_SqDefaultSeconds[kind], value, sizeof(value));
        FormatEx(help, sizeof(help), "Expeditions: seconds the %s side quest gives", g_SqKindIds[kind]);
        g_SqCvarSeconds[kind] = CreateConVar(name, value, help, FCVAR_NOTIFY, true, 5.0, true, 3600.0);
        if (kind == SQ_KIND_ESCORT)
        {
            continue;
        }
        FormatEx(name, sizeof(name), "renown_sidequest_%s_xp", g_SqKindIds[kind]);
        IntToString(g_SqDefaultXp[kind], value, sizeof(value));
        FormatEx(help, sizeof(help), "Expeditions: XP every merc gets for the %s side quest", g_SqKindIds[kind]);
        g_SqCvarXp[kind] = CreateConVar(name, value, help, FCVAR_NOTIFY, true, 0.0);
    }
    CreateSqKindConVars();
}

void SqDirectorMapStart()
{
    g_SqKind = SQ_KIND_NONE;
    g_SqLastKind = SQ_KIND_NONE;
    g_SqNextAt = 0.0;
    g_SqSkipBits = 0;
    g_SqOutcome = 0;
}

// The kinds renown_sidequest_kinds allows that the map can host now.
int SqFeasibleKinds()
{
    char list[SQ_KIND_LIST_LENGTH];
    g_SqCvarKinds.GetString(list, sizeof(list));
    int allowed = SqParseKinds(list);
    int bits = 0;
    for (int kind = 0; kind < SQ_KIND_COUNT; kind++)
    {
        if ((allowed & (1 << kind)) != 0 && SqKindFeasible(kind))
        {
            bits |= 1 << kind;
        }
    }
    return bits;
}

void TickSqDirector()
{
    if (!SqRunLive() || !SqIsPlainExpedition() || !g_SqCvarEnabled.BoolValue)
    {
        g_SqNextAt = 0.0;
        return;
    }
    if (!SqWaveRunning())
    {
        return;
    }
    float now = GetGameTime();
    if (g_SqNextAt <= 0.0)
    {
        g_SqNextAt = now + g_SqCvarFirst.FloatValue;
        return;
    }
    if (now < g_SqNextAt)
    {
        return;
    }
    if (SqEscortRunning() || SqExtractionOpen())
    {
        g_SqNextAt = now + 5.0;
        return;
    }
    if (g_SqSkipBits == 0 && !SqChanceHits(g_SqCvarChance.IntValue, GetRandomInt(0, 99)))
    {
        // No side quest this time; the next chance comes after another gap.
        RenownTrace("sidequest_pass", "chance=%d", g_SqCvarChance.IntValue);
        g_SqNextAt = now + g_SqCvarGap.FloatValue;
        return;
    }
    int kind = SqPickKind(SqFeasibleKinds() & ~g_SqSkipBits, g_SqLastKind, GetRandomInt(0, 9999));
    if (kind == SQ_KIND_NONE)
    {
        g_SqSkipBits = 0;
        g_SqNextAt = now + 15.0;
        return;
    }
    if (!StartSideQuest(kind))
    {
        g_SqSkipBits |= 1 << kind;
        g_SqNextAt = now + 1.0;
        return;
    }
    g_SqSkipBits = 0;
}

bool IsSideQuestRunning()
{
    return g_SqKind != SQ_KIND_NONE;
}

// Starts kind now. False when the map cannot host it.
bool StartSideQuest(int kind)
{
    char goal[96];
    SqSetFail("Time ran out", true);
    if (!SqStartKind(kind, goal, sizeof(goal)))
    {
        RenownTrace("sidequest_skip", "kind=%s", g_SqKindIds[kind]);
        return false;
    }
    g_SqKind = kind;
    g_SqLastKind = kind;
    g_SqOutcome = 0;
    strcopy(g_SqGoalText, sizeof(g_SqGoalText), goal);
    int seconds = g_SqCvarSeconds[kind].IntValue;
    g_SqEndsAt = GetGameTime() + float(seconds);
    RenownTrace("sidequest_start", "kind=%s seconds=%d", g_SqKindIds[kind], seconds);
    char what[48];
    FormatEx(what, sizeof(what), "side quest %s started", g_SqKindIds[kind]);
    SqLog(what, "%s, %d s", goal, seconds);
    RenownChatAll("{value}Side quest{reset}: %s", goal);
    if (kind != SQ_KIND_ESCORT)
    {
        // The Courier calls out its own escort.
        char clock[16], announcement[192];
        SqFormatClock(seconds, clock, sizeof(clock));
        FormatEx(announcement, sizeof(announcement), "SIDE QUEST\n%s\n%s on the clock", goal, clock);
        EmitSoundToAll(SQ_SOUND_START);
        ShowRenownAnnouncement(announcement);
    }
    return true;
}

void TickSideQuest()
{
    if (g_SqKind == SQ_KIND_NONE)
    {
        TickSqDirector();
        return;
    }
    if (!SqRunLive() || !SqIsPlainExpedition())
    {
        CancelSideQuest("the run is no plain Expedition now");
        return;
    }
    int kind = g_SqKind;
    float left = g_SqEndsAt - GetGameTime();
    SqHudBegin(g_SqKindTitles[kind], left > 0.0 ? RoundToCeil(left) : 0);
    int outcome = SqTickKind(kind, left <= 0.0);
    if (outcome > 0)
    {
        SucceedSideQuest();
    }
    else if (outcome < 0)
    {
        FailSideQuest();
    }
    else if (!SqEscortRunning())
    {
        // The Courier's own line holds this place while it walks.
        SqHudDraw(219, 164, 65, SQ_TICK + 0.3);
    }
}

// Ends the running side quest: 1 done, -1 failed, 0 stopped.
void EndSideQuest(int outcome)
{
    int kind = g_SqKind;
    g_SqKind = SQ_KIND_NONE;
    g_SqOutcome = outcome;
    if (kind == SQ_KIND_PROTECT)
    {
        SqRemoveEngineers();
    }
    SqGuardStop(SQ_GUARD_COURIER);
    SqZoneClose();
    SqMoreStop();
    SqHudClear();
    g_SqNextAt = GetGameTime() + g_SqCvarGap.FloatValue;
}

void SucceedSideQuest()
{
    int kind = g_SqKind;
    RenownTrace("sidequest_done", "kind=%s", g_SqKindIds[kind]);
    char what[48];
    FormatEx(what, sizeof(what), "side quest %s succeeded", g_SqKindIds[kind]);
    SqLog(what, "%s", g_SqGoalText);
    EndSideQuest(1);
    if (kind == SQ_KIND_ESCORT)
    {
        // The Courier paid and told the mercs itself.
        return;
    }
    int xp = SqPayTeam(SqCappedXp(g_SqCvarXp[kind].IntValue, g_SqCvarXpMax.IntValue), SQ_SOUND_SUCCESS);
    char announcement[192];
    if (xp > 0)
    {
        RenownChatAll("{value}Side quest done{reset}, {xp}+%d XP{reset} each", xp);
        FormatEx(announcement, sizeof(announcement), "SIDE QUEST COMPLETE\n%s\n+%d XP for every merc", g_SqGoalText, xp);
    }
    else
    {
        RenownChatAll("{value}Side quest done{reset}");
        FormatEx(announcement, sizeof(announcement), "SIDE QUEST COMPLETE\n%s", g_SqGoalText);
    }
    ShowRenownAnnouncement(announcement);
}

void FailSideQuest()
{
    int kind = g_SqKind;
    char reason[64];
    strcopy(reason, sizeof(reason), g_SqFailReason);
    bool tell = g_SqTellFail;
    RenownTrace("sidequest_fail", "kind=%s reason=%s", g_SqKindIds[kind], reason);
    char what[48];
    FormatEx(what, sizeof(what), "side quest %s failed", g_SqKindIds[kind]);
    SqLog(what, "%s. No reward, the run goes on", reason);
    EndSideQuest(-1);
    if (!tell)
    {
        return;
    }
    EmitSoundToAll(SQ_SOUND_FAIL);
    RenownChatAll("{error}%s{reset}, side quest failed", reason);
    char announcement[192];
    FormatEx(announcement, sizeof(announcement), "SIDE QUEST FAILED\n%s\nNo reward. The run goes on", reason);
    ShowRenownAnnouncement(announcement);
}

// Stops the running side quest quietly (a lost wave, the run's end, an
// admin). The next one waits for renown_sidequest_first again.
void CancelSideQuest(const char[] reason)
{
    if (g_SqKind != SQ_KIND_NONE)
    {
        char what[48];
        FormatEx(what, sizeof(what), "side quest %s stopped", g_SqKindIds[g_SqKind]);
        SqLog(what, "%s", reason);
        RenownTrace("sidequest_stop", "kind=%s", g_SqKindIds[g_SqKind]);
        EndSideQuest(0);
    }
    g_SqNextAt = 0.0;
}
