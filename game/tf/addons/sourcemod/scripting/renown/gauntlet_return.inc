#if defined _RENOWN_GAUNTLET_RETURN_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_RETURN_INCLUDED

// Gauntlet: a merc who comes back to the run they left (renowntf/renown#466).
// Every session of a Gauntlet has the squad's run id, and the boards and the
// API keep one row per run and merc, the last one saved. A session that began
// at 0 again would go over the row of the first and count the run twice. So
// what a merc leaves with is kept by their SteamID64 until the run or the map
// ends, and their next session in the same run goes on from it:
//
//   waves, boss waves   the row and the depth never go down
//   ducks paid          only new stars are paid (CheckpointRenownSession)
//   seconds played      the time away is not in it
//   waves already paid  XP is only for what they cleared since
//   run counted         gauntletRuns goes up once per run
//   run totals          the scoreboard and the like go on (run_totals.inc)
//
// Other Expedition sessions have a run id of their own and are not kept.
// Included from gauntlet_rewards.inc.

enum struct RenownGauntletReturn
{
    int waves;
    int bossWaves;
    int ducks;
    int seconds;
    int paidWaves;     // waves their XP was paid for
    int paidBossWaves; // boss waves their XP was paid for
    bool counted;      // the run is in their gauntletRuns
}

// Mercs who left the run below, by SteamID64.
StringMap g_GauntletReturns;
char g_GauntletReturnsRunId[64];

// What the session in play has been paid for.
int g_GauntletPaidWaves[MAXPLAYERS + 1];
int g_GauntletPaidBossWaves[MAXPLAYERS + 1];
bool g_GauntletRunCounted[MAXPLAYERS + 1];

// The run is over (FinishRenownRun, also at the end of the map).
void ForgetRenownGauntletReturns()
{
    g_GauntletReturnsRunId[0] = '\0';
    if (g_GauntletReturns != null)
    {
        g_GauntletReturns.Clear();
    }
}

// The XP for the waves since the last payment. Both sides are the whole run's
// XP, rounded after the playlist multiplier: the parts add up to what one
// payment would have been. Both use the multiplier of now, so a change of it
// never pays the earlier waves again.
int RenownGauntletNewXp(int waves, int bossWaves, int paidWaves, int paidBossWaves, int waveXp, int bossXp)
{
    if (paidWaves > waves)
    {
        paidWaves = waves;
    }
    if (paidBossWaves > bossWaves)
    {
        paidBossWaves = bossWaves;
    }
    int whole = ApplyRenownPlaylistXpMultiplier(RenownGauntletRunXp(waves, bossWaves, waveXp, bossXp));
    int paid = ApplyRenownPlaylistXpMultiplier(RenownGauntletRunXp(paidWaves, paidBossWaves, waveXp, bossXp));
    return whole > paid ? whole - paid : 0;
}

// The XP to pay now (SettleRenownGauntletMerc); these waves are paid after it.
int ClaimRenownGauntletXp(int client, int waves, int waveXp, int bossXp)
{
    int bossWaves = g_GauntletMercBossWaves[client];
    int xp = RenownGauntletNewXp(waves, bossWaves, g_GauntletPaidWaves[client], g_GauntletPaidBossWaves[client], waveXp, bossXp);
    g_GauntletPaidWaves[client] = waves;
    g_GauntletPaidBossWaves[client] = bossWaves;
    return xp;
}

// True the first time in a run: it counts in gauntletRuns now.
bool ClaimRenownGauntletRunCount(int client)
{
    if (g_GauntletRunCounted[client])
    {
        return false;
    }
    g_GauntletRunCounted[client] = true;
    return true;
}

// Keeps the slot's session under `key` (their SteamID64) for the rest of the
// run. The first merc of another run drops what was kept for the last one.
void SaveRenownGauntletReturn(int client, const char[] key, int seconds)
{
    if (key[0] == '\0' || g_ExpSessionRunId[client][0] == '\0')
    {
        return;
    }
    if (g_GauntletReturns == null)
    {
        g_GauntletReturns = new StringMap();
    }
    if (!StrEqual(g_GauntletReturnsRunId, g_ExpSessionRunId[client]))
    {
        g_GauntletReturns.Clear();
        strcopy(g_GauntletReturnsRunId, sizeof(g_GauntletReturnsRunId), g_ExpSessionRunId[client]);
    }
    RenownGauntletReturn saved;
    saved.waves = g_ExpSessionWaves[client];
    saved.bossWaves = g_GauntletMercBossWaves[client];
    saved.ducks = g_ExpSessionDucksPaid[client];
    saved.seconds = seconds;
    saved.paidWaves = g_GauntletPaidWaves[client];
    saved.paidBossWaves = g_GauntletPaidBossWaves[client];
    saved.counted = g_GauntletRunCounted[client];
    g_GauntletReturns.SetArray(key, saved, sizeof(saved));
}

// A new session in the slot, with its run id set: nothing is paid yet, or it
// goes on from what was kept. True when the merc came back.
bool RestoreRenownGauntletReturn(int client, const char[] key, int now)
{
    g_GauntletMercBossWaves[client] = 0;
    g_GauntletPaidWaves[client] = 0;
    g_GauntletPaidBossWaves[client] = 0;
    g_GauntletRunCounted[client] = false;
    RenownGauntletReturn saved;
    if (key[0] == '\0' || g_GauntletReturns == null || !StrEqual(g_GauntletReturnsRunId, g_ExpSessionRunId[client]) || !g_GauntletReturns.GetArray(key, saved, sizeof(saved)))
    {
        return false;
    }
    g_ExpSessionWaves[client] = saved.waves;
    g_ExpSessionDucksPaid[client] = saved.ducks;
    // As if they had joined that much play ago: the time away is left out.
    g_ExpSessionStartedAt[client] = now - saved.seconds;
    g_GauntletMercBossWaves[client] = saved.bossWaves;
    g_GauntletPaidWaves[client] = saved.paidWaves;
    g_GauntletPaidBossWaves[client] = saved.paidBossWaves;
    g_GauntletRunCounted[client] = saved.counted;
    return true;
}

// From BeginRenownSession, once a Gauntlet session has the squad's run id.
// `key`: the merc's SteamID64.
void ResumeRenownGauntletSession(int client, const char[] key)
{
    if (!RestoreRenownGauntletReturn(client, key, GetTime()))
    {
        StartRenownSessionTotals(client, "");
        return;
    }
    // Before the sync below, which sends them.
    StartRenownSessionTotals(client, key);
    int waves = GetRenownSessionWaves(client);
    RenownTrace("gauntlet_return", "client=%d waves=%d boss_waves=%d ducks=%d seconds=%d", client, waves, g_GauntletMercBossWaves[client], g_ExpSessionDucksPaid[client], GetRenownSessionSeconds(client));
    RenownChat(client, "Back in your {value}Gauntlet{reset} run, waves so far {value}%d{reset}", waves);
    // A sync between their join and this session reported the server's wave
    // under the same run id: put their own row back now.
    SyncPlayer(client);
}

// From EndRenownSession, after the last payment and save.
void KeepRenownGauntletSession(int client, const char[] key)
{
    if (!IsRenownGauntletRun())
    {
        return;
    }
    SaveRenownGauntletReturn(client, key, GetRenownSessionSeconds(client));
    KeepRenownMercRunTotals(client, key);
}
