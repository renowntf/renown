#if defined _RENOWN_LIVE_READY_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_READY_INCLUDED

// Who is ready and when the wave starts, in the live report. Included from
// live.inc.
//
// Between waves each merc's row says whether they readied up
// (players[].ready), and waveStartsAt is the moment TF2's start timer runs
// out, while it runs. Both are left out at any other time. The website shows
// them on the Live match screen.
//
// The radar's half second tick looks for a merc who readied or un-readied and
// for a start timer that began, moved or stopped, and sends the report then
// instead of on the next 5 second tick.

// TF2's start timer is 150 s at the longest. Anything past this is not one.
#define RENOWN_LIVE_START_MAX_SECONDS 600.0

// What the last look saw, so only a change sends a report.
bool g_LiveReadySeen[MAXPLAYERS + 1];
int g_LiveStartSeen;
// A change the website does not have yet: it waits while a report is open.
bool g_LiveReadyPending;

// A lost wave shows as lost on the website for a while.
bool IsRenownLiveLostShown(int now)
{
    return g_LiveOutcome == RENOWN_LIVE_OUTCOME_LOST && now - g_LiveOutcomeAt < RENOWN_LIVE_LOST_SECONDS;
}

// True while the report's phase is "setup" and TF2 takes a ready.
bool IsRenownLiveReadyShown()
{
    return IsRenownMvmRuntime() && GameRules_GetRoundState() == RoundState_BetweenRounds
        && g_LiveOutcome != RENOWN_LIVE_OUTCOME_WON && !IsRenownLiveLostShown(GetTime());
}

// The second the wave starts, or 0 when no start timer runs. `known` is what
// the last look made of the same timer: it stays, so that rounding does not
// move the website's countdown back and forth by a second.
int GetRenownLiveStartUnix(float restart, float gameTime, int now, int known)
{
    float left = restart - gameTime;
    if (restart <= 0.0 || left <= 0.0 || left > RENOWN_LIVE_START_MAX_SECONDS)
    {
        return 0;
    }
    int start = now + RoundToCeil(left);
    int moved = start - known;
    return moved >= -1 && moved <= 1 ? known : start;
}

int ReadRenownLiveStartUnix()
{
    if (!IsRenownLiveReadyShown())
    {
        return 0;
    }
    return GetRenownLiveStartUnix(GameRules_GetPropFloat("m_flRestartRoundTime"), GetGameTime(), GetTime(), g_LiveStartSeen);
}

// Each half second (radar.inc).
void LookRenownLiveReady()
{
    bool shown = IsRenownLiveReadyShown();
    bool changed;
    int readied;
    for (int client = 1; client <= MaxClients; client++)
    {
        bool ready = shown && IsRenownPlayer(client) && IsRenownLiveMerc(client) && IsRenownMercReady(client);
        if (ready)
        {
            readied++;
        }
        if (ready != g_LiveReadySeen[client])
        {
            g_LiveReadySeen[client] = ready;
            changed = true;
        }
    }
    int start = ReadRenownLiveStartUnix();
    if (start != g_LiveStartSeen)
    {
        g_LiveStartSeen = start;
        changed = true;
    }
    if (changed)
    {
        g_LiveReadyPending = true;
        RenownTrace("live_ready", "shown=%d ready=%d start_in=%d", shown, readied, start > 0 ? start - GetTime() : 0);
    }
    if (g_LiveReadyPending)
    {
        SyncRenownLiveMatch();
    }
}

#if defined _ripext_included_
// Between waves only, and never for a bot.
void AddRenownLiveReady(JSONObject player, bool shown, bool bot, bool ready)
{
    if (shown && !bot)
    {
        player.SetBool("ready", ready);
    }
}

void AddRenownLiveStart(JSONObject payload, int startUnix)
{
    if (startUnix > 0)
    {
        char startsAt[32];
        FormatRenownIsoTime(startUnix, startsAt, sizeof(startsAt));
        payload.SetString("waveStartsAt", startsAt);
    }
}
#endif

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_LiveReady()
{
    AssertEq("TF2's timer is off", GetRenownLiveStartUnix(-1.0, 500.0, 1000, 0), 0);
    AssertEq("a timer that ran out says nothing", GetRenownLiveStartUnix(500.0, 500.0, 1000, 1000), 0);
    AssertEq("10 seconds from now", GetRenownLiveStartUnix(510.0, 500.0, 1000, 0), 1010);
    AssertEq("a part of a second counts as one", GetRenownLiveStartUnix(509.2, 500.0, 1000, 0), 1010);
    AssertEq("the same timer a little later keeps its second", GetRenownLiveStartUnix(510.0, 501.9, 1001, 1010), 1010);
    AssertEq("and so a little earlier", GetRenownLiveStartUnix(510.0, 500.1, 1001, 1010), 1010);
    AssertEq("the last merc's ready cuts 150 s to 10", GetRenownLiveStartUnix(510.0, 500.0, 1000, 1150), 1010);
    AssertEq("a value that is no start timer is left out", GetRenownLiveStartUnix(9000.0, 500.0, 1000, 0), 0);

#if defined _ripext_included_
    char text[256];
    JSONObject row = new JSONObject();
    AddRenownLiveReady(row, false, false, true);
    AddRenownLiveReady(row, true, true, true);
    AssertFalse("no ready state in a wave or for a bot", row.HasKey("ready"));
    AddRenownLiveReady(row, true, false, true);
    AssertTrue("a merc who readied", row.HasKey("ready") && row.GetBool("ready"));
    AddRenownLiveReady(row, true, false, false);
    AssertFalse("and one who did not", row.GetBool("ready"));
    AddRenownLiveStart(row, 0);
    AssertFalse("no start time while no timer runs", row.HasKey("waveStartsAt"));
    AddRenownLiveStart(row, 1796000000);
    row.GetString("waveStartsAt", text, sizeof(text));
    AssertStrEq("the start time is ISO 8601 in UTC", text, "2026-11-30T00:53:20Z");
    delete row;
#endif

    // A merc readies between waves: the next look has it once, and a change
    // waits until a report can go.
    int merc = CreateRenownExpTestMerc("LiveR");
    AssertTrue("a stand-in merc", merc > 0);
    if (merc <= 0)
    {
        return;
    }
    RoundState savedState = GameRules_GetRoundState();
    float savedRestart = GameRules_GetPropFloat("m_flRestartRoundTime");
    int savedOutcome = g_LiveOutcome, savedOutcomeAt = g_LiveOutcomeAt;
    g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
    GameRules_SetProp("m_iRoundState", RoundState_BetweenRounds);
    if (IsRenownMvmRuntime() && RenownMercTeam() == view_as<int>(TFTeam_Red))
    {
        GameRules_SetPropFloat("m_flRestartRoundTime", -1.0);
        GameRules_SetProp("m_bPlayerReady", 0, 1, merc);
        LookRenownLiveReady();
        AssertFalse("nobody is ready", g_LiveReadySeen[merc]);
        g_LiveReadyPending = false;
        LookRenownLiveReady();
        AssertFalse("nothing new sends nothing", g_LiveReadyPending);

        GameRules_SetProp("m_bPlayerReady", 1, 1, merc);
        GameRules_SetPropFloat("m_flRestartRoundTime", GetGameTime() + 10.0);
        LookRenownLiveReady();
        AssertTrue("the merc's ready is seen", g_LiveReadySeen[merc]);
        AssertEq("with the start timer", g_LiveStartSeen - GetTime(), 10);

        g_LiveOutcome = RENOWN_LIVE_OUTCOME_LOST;
        g_LiveOutcomeAt = GetTime();
        AssertFalse("a lost wave is shown as lost first", IsRenownLiveReadyShown());
        g_LiveOutcome = RENOWN_LIVE_OUTCOME_NONE;
        GameRules_SetProp("m_iRoundState", RoundState_RoundRunning);
        LookRenownLiveReady();
        AssertFalse("in a wave nobody is said to be ready", g_LiveReadySeen[merc]);
        AssertEq("and there is no start time", g_LiveStartSeen, 0);
        GameRules_SetProp("m_bPlayerReady", 0, 1, merc);
    }
    g_LiveOutcome = savedOutcome;
    g_LiveOutcomeAt = savedOutcomeAt;
    GameRules_SetPropFloat("m_flRestartRoundTime", savedRestart);
    GameRules_SetProp("m_iRoundState", savedState);
    KickRenownExpTestMerc(merc);
}
#endif
