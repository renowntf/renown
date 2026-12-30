#if defined _RENOWN_RUN_TOTALS_INCLUDED
    #endinput
#endif
#define _RENOWN_RUN_TOTALS_INCLUDED

// What a merc who left had done in this run, kept under their SteamID64 for
// the rest of the run and given back when they return (#492), like their
// cleared waves (wave_credit.inc). Each owner keeps its own part: the live
// report's numbers (live.inc), the scoreboard over the run (live_totals.inc)
// and the run debrief (mvm_stats_store.inc). Kept are the gains, never a
// player's saved totals. Included from live.inc.

// The parts by "<part>:<SteamID64>", and the run (g_LiveRunSerial) they are of.
StringMap g_RunTotalsAway;
int g_RunTotalsSerial;

// Parts of an earlier run are thrown away.
void EnsureRenownRunTotals()
{
    if (g_RunTotalsAway == null)
    {
        g_RunTotalsAway = new StringMap();
    }
    if (g_RunTotalsSerial != g_LiveRunSerial)
    {
        g_RunTotalsSerial = g_LiveRunSerial;
        g_RunTotalsAway.Clear();
    }
}

void KeepRenownRunTotals(const char[] part, const char[] key, const int[] totals, int count)
{
    if (key[0] == '\0')
    {
        return;
    }
    EnsureRenownRunTotals();
    char name[48];
    FormatEx(name, sizeof(name), "%s:%s", part, key);
    g_RunTotalsAway.SetArray(name, totals, count);
}

// What was kept for this merc. It stays kept: a merc can leave again before
// their numbers were read once.
bool GetRenownRunTotals(const char[] part, const char[] key, int[] totals, int count)
{
    if (key[0] == '\0')
    {
        return false;
    }
    EnsureRenownRunTotals();
    char name[48];
    FormatEx(name, sizeof(name), "%s:%s", part, key);
    return g_RunTotalsAway.GetArray(name, totals, count);
}

// The merc leaves, after their last save and sync. An Expedition merc's run
// is their own session, which ends as they leave (exp_session.inc).
void RenownRunTotalsClientDisconnect(int client)
{
    char key[32];
    if (IsRenownExpeditionMode() || !GetRenownWaveCreditKey(client, key, sizeof(key)))
    {
        return;
    }
    int userId = GetClientUserId(client);
    KeepRenownLiveScores(client, userId, key);
    if (g_StateLoaded[client])
    {
        KeepRenownLiveBaseline(client, userId, key, GetCookieInt(client, g_CookieCareerXp));
        KeepRenownMvmRunBase(client, userId, key);
    }
}
