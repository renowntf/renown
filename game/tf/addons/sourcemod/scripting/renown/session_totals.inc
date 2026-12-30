#if defined _RENOWN_SESSION_TOTALS_INCLUDED
    #endinput
#endif
#define _RENOWN_SESSION_TOTALS_INCLUDED

// What a merc did in their own session (renowntf/renown#914): the scoreboard,
// damage, healing and robots of the run report, and the live page's numbers.
// They are counted from the same start as a mission's run (live.inc,
// live_totals.inc, mvm_stats_store.inc), but that start is the merc's join.
// A session starts them again. Included from exp.inc.

// The session starts: everything is at 0, plus what was kept under `key`, the
// SteamID64 of a merc who is back in their Gauntlet run. "" for all others.
void StartRenownSessionTotals(int client, const char[] key)
{
    int userId = GetClientUserId(client);
    // What the scoreboard grew by until now is not of this session.
    SampleRenownMvmScoreboard(client);
    StartRenownMvmRunBase(client, userId, key);
    RestartRenownLiveBaseline(client, key);
    int now[LiveScore_Count];
    ReadRenownLiveScores(client, now);
    StartRenownSlotScores(client, userId, key, now);
}

// The server started a new run, and g_LiveRunSerial moved on. A session that
// is still open goes on, and so do its numbers.
void CarryRenownSessionTotals()
{
    if (!IsRenownExpeditionMode())
    {
        return;
    }
    int before = g_LiveRunSerial - 1;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!HasRenownSession(client))
        {
            continue;
        }
        if (g_MvmRunBaseSerial[client] == before)
        {
            g_MvmRunBaseSerial[client] = g_LiveRunSerial;
        }
        if (g_LiveBaseSerial[client] == before)
        {
            g_LiveBaseSerial[client] = g_LiveRunSerial;
        }
        if (g_LiveScoreSerial[client] == before)
        {
            g_LiveScoreSerial[client] = g_LiveRunSerial;
        }
    }
}
