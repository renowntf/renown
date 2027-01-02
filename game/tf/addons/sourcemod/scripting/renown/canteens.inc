#if defined _RENOWN_CANTEENS_INCLUDED
    #endinput
#endif
#define _RENOWN_CANTEENS_INCLUDED

// Canteens by kind (renowntf/renown#1227): which Power Up Canteens a merc
// used and, as a Medic, shared, per wave of the run. The totals stay the
// stats canteensUsed and canteensShared (mvm_stats.inc), which achievements
// read; this only says which kinds they were. The API and the site read it as
// game-data canteens.ts.
//
// Kept by the run and the merc's SteamID64 and not by the slot, so a merc who
// comes back in the same run goes on from what they had.

// The order of CANTEEN_KINDS in game-data canteens.ts.
enum
{
    RenownCanteen_Uber,
    RenownCanteen_Crits,
    RenownCanteen_Ammo,
    RenownCanteen_Recall,
    RenownCanteen_Building,
    RenownCanteen_Count
};

char g_RenownCanteenKinds[RenownCanteen_Count][] =
{
    "uber",
    "crits",
    "ammo",
    "recall",
    "building"
};

// What one merc used and shared in one wave.
enum struct RenownCanteenRow
{
    char run[64];
    char key[32];
    // The canteens of the bots on this merc's team, all waves in one row.
    bool bots;
    int wave;
    int used[RenownCanteen_Count];
    int shared[RenownCanteen_Count];
}

ArrayList g_RenownCanteenRows;

// Whether the API takes the kinds: its sync answer says so. An older API
// refuses a whole sync with a field it does not know.
bool g_RenownCanteenKindsTaken;

// TF2's event of a share names the Medic and not the canteen. TF2 sends it in
// the same tick as the use it belongs to, so the two find each other here. A
// share without a use in its tick has no known kind, and only the total
// counts it.
int g_RenownCanteenUsedTick[MAXPLAYERS + 1] = { -1, ... };
int g_RenownCanteenUsedKind[MAXPLAYERS + 1] = { -1, ... };
int g_RenownCanteenShareTick[MAXPLAYERS + 1] = { -1, ... };

#if defined _ripext_included_
void ReadRenownCanteenKindsTaken(HTTPResponse response)
{
    g_RenownCanteenKindsTaken = response.Data != null && GetRenownJsonBool(view_as<JSONObject>(response.Data), "canteenKinds");
}
#endif

// After a sync that failed: the next one goes to an API that may be older.
void ForgetRenownCanteenKindsTaken()
{
    g_RenownCanteenKindsTaken = false;
}

// The "type" of player_used_powerup_bottle (TF2's PowerupBottleType_t) as a
// kind, or -1 for none and for one this plugin does not know.
int GetRenownCanteenKind(int type)
{
    switch (type)
    {
        case 1: return RenownCanteen_Crits;
        case 2: return RenownCanteen_Uber;
        case 3: return RenownCanteen_Recall;
        case 4: return RenownCanteen_Ammo;
        case 5: return RenownCanteen_Building;
    }
    return -1;
}

// player_used_powerup_bottle, from Event_RenownMvmStat.
void NoteRenownCanteenUsed(int client, int type)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    int kind = GetRenownCanteenKind(type);
    int tick = GetGameTickCount();
    bool isShared = g_RenownCanteenShareTick[client] == tick;
    g_RenownCanteenShareTick[client] = -1;
    g_RenownCanteenUsedTick[client] = isShared ? -1 : tick;
    g_RenownCanteenUsedKind[client] = kind;
    CountRenownCanteen(client, kind, false);
    if (isShared)
    {
        CountRenownCanteen(client, kind, true);
    }
}

// mvm_medic_powerup_shared, from Event_RenownMvmStat.
void NoteRenownCanteenShared(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    int tick = GetGameTickCount();
    if (g_RenownCanteenUsedTick[client] != tick)
    {
        g_RenownCanteenShareTick[client] = tick;
        return;
    }
    g_RenownCanteenUsedTick[client] = -1;
    CountRenownCanteen(client, g_RenownCanteenUsedKind[client], true);
}

// A merc's own canteen, or a bot's: that one stands apart, in the report of
// every merc it played with.
void CountRenownCanteen(int client, int kind, bool isShared)
{
    if (kind < 0)
    {
        return;
    }
    if (IsRenownPlayer(client))
    {
        CountRenownCanteenFor(client, false, kind, isShared);
        return;
    }
    if (!IsRenownLiveMerc(client) || !IsFakeClient(client))
    {
        return;
    }
    for (int merc = 1; merc <= MaxClients; merc++)
    {
        if (IsRenownPlayer(merc))
        {
            CountRenownCanteenFor(merc, true, kind, isShared);
        }
    }
}

void CountRenownCanteenFor(int merc, bool bots, int kind, bool isShared)
{
    char run[64], key[32];
    if (GetRenownCanteenOwner(merc, run, sizeof(run), key, sizeof(key)))
    {
        AddRenownCanteen(run, key, bots, bots ? 0 : GetRenownCanteenWave(merc), kind, isShared);
    }
}

// The run and the merc a canteen is kept for. False while there is no run to
// report, or Steam has not said who they are.
bool GetRenownCanteenOwner(int merc, char[] run, int runLength, char[] key, int keyLength)
{
    if (!HasRenownRunToReport(merc))
    {
        return false;
    }
    GetRenownHeadRunId(merc, run, runLength);
    if (run[0] == '\0')
    {
        return false;
    }
#if defined RENOWN_TESTS
    // The self-test's stand-in merc is a bot without a Steam ID.
    if (IsRenownTestMerc(merc))
    {
        FormatEx(key, keyLength, "test-%d", merc);
        return true;
    }
#endif
    return GetRenownWaveCreditKey(merc, key, keyLength);
}

// The wave being played: the merc's own in an Expedition, where the count is
// of the waves they survived. Before the first wave it is wave 1.
int GetRenownCanteenWave(int merc)
{
    int wave = HasRenownSession(merc) ? GetRenownSessionWaves(merc) + 1 : g_Wave;
    return wave > 0 ? wave : 1;
}

void AddRenownCanteen(const char[] run, const char[] key, bool bots, int wave, int kind, bool isShared)
{
    if (g_RenownCanteenRows == null)
    {
        g_RenownCanteenRows = new ArrayList(sizeof(RenownCanteenRow));
    }
    int index = FindRenownCanteenRow(run, key, bots, wave);
    if (index < 0)
    {
        DropRenownOldCanteens();
        RenownCanteenRow added;
        strcopy(added.run, sizeof(added.run), run);
        strcopy(added.key, sizeof(added.key), key);
        added.bots = bots;
        added.wave = wave;
        index = g_RenownCanteenRows.PushArray(added, sizeof(added));
    }
    RenownCanteenRow row;
    g_RenownCanteenRows.GetArray(index, row, sizeof(row));
    if (isShared)
    {
        row.shared[kind]++;
    }
    else
    {
        row.used[kind]++;
    }
    g_RenownCanteenRows.SetArray(index, row, sizeof(row));
}

int FindRenownCanteenRow(const char[] run, const char[] key, bool bots, int wave)
{
    RenownCanteenRow row;
    for (int index = g_RenownCanteenRows.Length - 1; index >= 0; index--)
    {
        g_RenownCanteenRows.GetArray(index, row, sizeof(row));
        if (row.bots == bots && row.wave == wave && StrEqual(row.key, key) && StrEqual(row.run, run))
        {
            return index;
        }
    }
    return -1;
}

// Rows of a run that is over: no sync reports them any more.
void DropRenownOldCanteens()
{
    RenownCanteenRow row;
    for (int index = g_RenownCanteenRows.Length - 1; index >= 0; index--)
    {
        g_RenownCanteenRows.GetArray(index, row, sizeof(row));
        if (!IsRenownCanteenRunOpen(row.run))
        {
            g_RenownCanteenRows.Erase(index);
        }
    }
}

bool IsRenownCanteenRunOpen(const char[] run)
{
    if (StrEqual(run, g_RunId))
    {
        return true;
    }
    char open[64];
    for (int merc = 1; merc <= MaxClients; merc++)
    {
        if (HasRenownSession(merc))
        {
            GetRenownHeadRunId(merc, open, sizeof(open));
            if (StrEqual(run, open))
            {
                return true;
            }
        }
    }
    return false;
}

#if defined _ripext_included_
// "canteens" in a sync's run. Sent with nothing in it too: then the API knows
// that this run counts kinds and the merc used none.
void AddRenownRunCanteens(int client, JSONObject run)
{
    char runId[64], key[32];
    if (g_RenownCanteenKindsTaken && GetRenownCanteenOwner(client, runId, sizeof(runId), key, sizeof(key)))
    {
        FillRenownRunCanteens(runId, key, run);
    }
}

void FillRenownRunCanteens(const char[] runId, const char[] key, JSONObject run)
{
    int used[RenownCanteen_Count], shared[RenownCanteen_Count];
    int botsUsed[RenownCanteen_Count], botsShared[RenownCanteen_Count];
    JSONArray waves = new JSONArray();
    int rows = g_RenownCanteenRows == null ? 0 : g_RenownCanteenRows.Length;
    // A long run sends its last waves; the totals have them all.
    int early = CountRenownCanteenWaves(runId, key) - RENOWN_MAX_WAVE_RECORDS;
    RenownCanteenRow row;
    for (int index = 0; index < rows; index++)
    {
        g_RenownCanteenRows.GetArray(index, row, sizeof(row));
        if (!StrEqual(row.key, key) || !StrEqual(row.run, runId))
        {
            continue;
        }
        if (row.bots)
        {
            AddUpRenownCanteens(botsUsed, row.used);
            AddUpRenownCanteens(botsShared, row.shared);
            continue;
        }
        AddUpRenownCanteens(used, row.used);
        AddUpRenownCanteens(shared, row.shared);
        if (early > 0)
        {
            early--;
            continue;
        }
        JSONObject wave = new JSONObject();
        wave.SetInt("wave", row.wave);
        SetRenownCanteenCounts(wave, "used", row.used);
        SetRenownCanteenCounts(wave, "shared", row.shared);
        waves.Push(wave);
        delete wave;
    }
    JSONObject bots = new JSONObject();
    SetRenownCanteenCounts(bots, "used", botsUsed);
    SetRenownCanteenCounts(bots, "shared", botsShared);
    JSONObject canteens = new JSONObject();
    SetRenownCanteenCounts(canteens, "used", used);
    SetRenownCanteenCounts(canteens, "shared", shared);
    canteens.Set("waves", waves);
    canteens.Set("bots", bots);
    run.Set("canteens", canteens);
    delete canteens;
    delete bots;
    delete waves;
}

int CountRenownCanteenWaves(const char[] runId, const char[] key)
{
    int waves = 0;
    int rows = g_RenownCanteenRows == null ? 0 : g_RenownCanteenRows.Length;
    RenownCanteenRow row;
    for (int index = 0; index < rows; index++)
    {
        g_RenownCanteenRows.GetArray(index, row, sizeof(row));
        if (!row.bots && StrEqual(row.key, key) && StrEqual(row.run, runId))
        {
            waves++;
        }
    }
    return waves;
}

void AddUpRenownCanteens(int total[RenownCanteen_Count], const int counts[RenownCanteen_Count])
{
    for (int kind = 0; kind < RenownCanteen_Count; kind++)
    {
        total[kind] += counts[kind];
    }
}

// Only the kinds with a count.
void SetRenownCanteenCounts(JSONObject part, const char[] name, const int counts[RenownCanteen_Count])
{
    JSONObject kinds = new JSONObject();
    for (int kind = 0; kind < RenownCanteen_Count; kind++)
    {
        if (counts[kind] > 0)
        {
            kinds.SetInt(g_RenownCanteenKinds[kind], counts[kind]);
        }
    }
    part.Set(name, kinds);
    delete kinds;
}
#endif
