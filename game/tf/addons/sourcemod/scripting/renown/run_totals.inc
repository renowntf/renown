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

// A part can be one contract, named by its id.
#define RENOWN_RUN_TOTALS_PART (RENOWN_CONTRACT_ID_LENGTH + 16)
#define RENOWN_RUN_TOTALS_NAME (RENOWN_RUN_TOTALS_PART + 32)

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
    char name[RENOWN_RUN_TOTALS_NAME];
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
    char name[RENOWN_RUN_TOTALS_NAME];
    FormatEx(name, sizeof(name), "%s:%s", part, key);
    return g_RunTotalsAway.GetArray(name, totals, count);
}

// The merc leaves, after their last save and sync. An Expedition merc's run
// is their own session, which ended before this: a Gauntlet's kept its totals
// then (gauntlet_return.inc), any other is over.
void RenownRunTotalsClientDisconnect(int client)
{
    char key[32];
    if (IsRenownExpeditionMode() || !GetRenownWaveCreditKey(client, key, sizeof(key)))
    {
        return;
    }
    KeepRenownMercRunTotals(client, key);
}

// Every part of the merc's numbers in this run, under `key`.
void KeepRenownMercRunTotals(int client, const char[] key)
{
    int userId = GetClientUserId(client);
    KeepRenownLiveScores(client, userId, key);
    if (g_StateLoaded[client])
    {
        KeepRenownLiveBaseline(client, userId, key, GetCookieInt(client, g_CookieCareerXp));
        KeepRenownMvmRunBase(client, userId, key);
    }
}

// The contracts that moved in this run, by id: the list can load again in
// another order while the merc is away. Each is kept with its period, so a
// daily or weekly one that starts over in between is not mixed up.
void KeepRenownLiveContracts(int client, const char[] key)
{
    char part[RENOWN_RUN_TOTALS_PART];
    int kept[2], moved[1];
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        kept[0] = g_ContractProgress[client][contract] - g_LiveBaseContract[client][contract];
        if (kept[0] <= 0)
        {
            continue;
        }
        kept[1] = g_ContractPeriod[client][contract];
        FormatEx(part, sizeof(part), "contract %s", g_ContractIds[contract]);
        KeepRenownRunTotals(part, key, kept, sizeof(kept));
        moved[0]++;
    }
    if (moved[0] > 0)
    {
        KeepRenownRunTotals("contracts", key, moved, sizeof(moved));
    }
}

// After the slot's contracts start from their counts now (live.inc).
void BringBackRenownLiveContracts(int client, const char[] key)
{
    char part[RENOWN_RUN_TOTALS_PART];
    int kept[2], moved[1];
    if (!GetRenownRunTotals("contracts", key, moved, sizeof(moved)))
    {
        return;
    }
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        FormatEx(part, sizeof(part), "contract %s", g_ContractIds[contract]);
        if (GetRenownRunTotals(part, key, kept, sizeof(kept)) && kept[1] == g_ContractPeriod[client][contract])
        {
            g_LiveBaseContract[client][contract] = NonNegativeRenownLive(g_ContractProgress[client][contract] - kept[0]);
        }
    }
}

#if defined RENOWN_TESTS
// A slot whose first contract stands at `progress`, as a merc just joined.
// Answers where that contract started in this run.
static int JoinRenownRunContractsTestSlot(int client, const char[] key, int period, int progress)
{
    g_ContractPeriod[client][0] = period;
    g_ContractProgress[client][0] = progress;
    g_LiveBaseContract[client][0] = progress;
    BringBackRenownLiveContracts(client, key);
    return g_LiveBaseContract[client][0];
}

// A merc who returns in the same run keeps what their contracts gained in it.
// It uses the last player slot, which TF2 never gives a client.
public void RenownTest_RunContractsReconnect()
{
    AssertTrue("contracts loaded", g_ContractCount >= 2);
    int client = MAXPLAYERS;
    char merc[] = "76561190000000001";
    char other[] = "76561190000000002";
    StringMap savedAway = g_RunTotalsAway;
    int savedAwaySerial = g_RunTotalsSerial;
    int savedRunSerial = g_LiveRunSerial;
    // A failed check throws, so they wait until everything is put back.
    int got[6];
    g_RunTotalsAway = null;

    // The first contract goes from 4 to 10, the second one stays at 5.
    JoinRenownRunContractsTestSlot(client, merc, 7, 4);
    g_ContractProgress[client][0] = 10;
    g_ContractProgress[client][1] = 5;
    g_LiveBaseContract[client][1] = 5;
    KeepRenownLiveContracts(client, merc);

    got[0] = JoinRenownRunContractsTestSlot(client, other, 7, 10);
    got[1] = JoinRenownRunContractsTestSlot(client, merc, 7, 10);
    got[2] = g_LiveBaseContract[client][1];
    got[3] = JoinRenownRunContractsTestSlot(client, merc, 7, 1);
    got[4] = JoinRenownRunContractsTestSlot(client, merc, 8, 10);
    g_LiveRunSerial++;
    got[5] = JoinRenownRunContractsTestSlot(client, merc, 7, 10);

    delete g_RunTotalsAway;
    g_RunTotalsAway = savedAway;
    g_RunTotalsSerial = savedAwaySerial;
    g_LiveRunSerial = savedRunSerial;
    for (int contract = 0; contract < 2; contract++)
    {
        g_ContractPeriod[client][contract] = 0;
        g_ContractProgress[client][contract] = 0;
        g_LiveBaseContract[client][contract] = 0;
    }

    AssertEq("the slot's next merc has gained nothing", got[0], 10);
    AssertEq("the merc's contract still started at 4", got[1], 4);
    AssertEq("one that did not move started where it is", got[2], 5);
    AssertEq("one that started over never starts below 0", got[3], 0);
    AssertEq("a new day or week starts from now", got[4], 10);
    AssertEq("and so does a new run", got[5], 10);
}
#endif
