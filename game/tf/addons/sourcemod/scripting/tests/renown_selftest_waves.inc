// Self-test modes: map start, the merc's part while waves run, and wave checks.
// Included from renown_selftest_modes.inc.

void OnModesMapStart()
{
    g_StartSeen = false;
    g_ClearedWaveHadStart = false;
    g_Hold = false;
    g_FollowCourier = false;
    g_CourierUserId = 0;
    g_BossRef = INVALID_ENT_REFERENCE;
    g_WaveCheckSerial++;
    OnGauntletMapStart();
    OnCivilianMapStart();
    OnScaleMapStart();
}

// After the static checks, before the first wave.
void OnModesStaticDone()
{
    if (!HasRenownTrace())
    {
        Result("WARN", "renown", "the Renown test build is not loaded; only the map and wave checks run");
        return;
    }
    if (g_EntryMods[0] != '\0')
    {
        ServerCommand("sm_renown_test_modifiers %s", g_EntryMods);
    }
    else
    {
        ServerCommand("sm_renown_test_modifiers none");
    }
    OnScaleStaticDone();
    FindMercPost();
    OnQueueStaticDone();
    OnHeadsStaticDone();
}

void OnModesWaveStart()
{
    g_TraceWave.Clear();
    OnScaleWaveStart();
}

// Each second while waves run: play the merc's part.
void TickModes()
{
    int merc = GetClientOfUserId(g_MercUserId);
    if (merc <= 0 || !IsClientInGame(merc))
    {
        return;
    }
    // A Gauntlet holds the merc down until the wave ends or a wipe restarts
    // it; Renown brings them back, not the test.
    TickGauntlet(merc);
    if (!IsPlayerAlive(merc))
    {
        if (!IsGauntletEntry())
        {
            TF2_RespawnPlayer(merc);
        }
        return;
    }
    float mercPos[3];
    GetClientAbsOrigin(merc, mercPos);

    if (g_Hold)
    {
        if (GetVectorDistance(mercPos, g_HoldPos) > 24.0)
        {
            float spot[3];
            spot = g_HoldPos;
            spot[2] += 4.0;
            float stop[3];
            TeleportEntity(merc, spot, NULL_VECTOR, stop);
        }
    }
    else if (FindCourier() > 0)
    {
        int courier = FindCourier();
        float courierPos[3];
        GetClientAbsOrigin(courier, courierPos);
        // Near enough to get a downed Civilian up (120 units).
        if (GetVectorDistance(mercPos, courierPos) > (g_CivilianUp ? 100.0 : 160.0))
        {
            courierPos[0] += 48.0;
            courierPos[2] += 8.0;
            TeleportEntity(merc, courierPos, NULL_VECTOR, NULL_VECTOR);
        }
    }
    else if (g_Post && GetVectorDistance(mercPos, g_PostPos) > 96.0)
    {
        float stop[3];
        TeleportEntity(merc, g_PostPos, NULL_VECTOR, stop);
    }

    // The Courier's guard, also while the merc stands on the Teleporter.
    GuardCourier(merc);
    TickCivilian();
    TickScale(merc);

    // A defender shoots the bomb carrier first: a robot holding a flag is
    // taken down at once, so a wave is not lost while the rest walk.
    int flag = -1;
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        int carrier = GetEntPropEnt(flag, Prop_Send, "m_hOwnerEntity");
        if (carrier >= 1 && carrier <= MaxClients && IsClientInGame(carrier) && GetClientTeam(carrier) == 3 && IsPlayerAlive(carrier))
        {
            SDKHooks_TakeDamage(carrier, merc, merc, 100000.0, DMG_GENERIC);
        }
    }

    // Credits: every pack on the floor goes to the merc, who picks it up.
    // BringPack has already sent each new one; this is for a merc who moved.
    GetClientAbsOrigin(merc, mercPos);
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "item_currencypack_*")) != -1)
    {
        TeleportEntity(entity, mercPos, NULL_VECTOR, NULL_VECTOR);
    }

    // A Halloween boss: a few seconds to show up, then hit it until it drops.
    if (g_BossRef != INVALID_ENT_REFERENCE && GetEngineTime() - g_BossAt >= 3.0)
    {
        int boss = EntRefToEntIndex(g_BossRef);
        if (boss > 0 && IsValidEntity(boss))
        {
            SDKHooks_TakeDamage(boss, merc, merc, 2500.0, DMG_BULLET);
        }
        else
        {
            g_BossRef = INVALID_ENT_REFERENCE;
        }
    }
}

// A new pack goes to the merc on the next frame. Half a second after a drop
// TF2 pays a pack that came to rest inside the box of a robot spawn room or a
// death zone to all of RED and removes it, and pl_upward's first robot spawn
// is one box over the whole yard, so the merc hardly ever picked one up (#337).
void BringPack(int entity)
{
    RequestFrame(Frame_BringPack, EntIndexToEntRef(entity));
}

public void Frame_BringPack(int ref)
{
    int pack = EntRefToEntIndex(ref);
    int merc = GetClientOfUserId(g_MercUserId);
    if (!g_Running || pack == INVALID_ENT_REFERENCE || !IsValidEntity(pack) || merc <= 0 || !IsClientInGame(merc) || !IsPlayerAlive(merc))
    {
        return;
    }
    float mercPos[3];
    float stop[3];
    GetClientAbsOrigin(merc, mercPos);
    TeleportEntity(pack, mercPos, NULL_VECTOR, stop);
}

// nCreditsAcquired in TF2's wave stats: dropped, acquired, bonus.
#define WAVE_STATS_ACQUIRED 1

// Credits the game has paid RED this mission without the bonus, picked up or
// paid by TF2 itself. The three tables together, as TF2 moves a wave from one
// to the next when it ends.
int GameCreditsPaid()
{
    int stats = FindEntityByClassname(-1, "tf_mann_vs_machine_stats");
    if (stats == -1)
    {
        return 0;
    }
    return GetEntProp(stats, Prop_Send, "m_runningTotalWaveStats", _, WAVE_STATS_ACQUIRED)
        + GetEntProp(stats, Prop_Send, "m_previousWaveStats", _, WAVE_STATS_ACQUIRED)
        + GetEntProp(stats, Prop_Send, "m_currentWaveStats", _, WAVE_STATS_ACQUIRED);
}

// Something the merc is in the middle of when the waves run out.
bool IsModesBusy()
{
    if (g_Hold)
    {
        return true;
    }
    if (g_BossRef != INVALID_ENT_REFERENCE)
    {
        int boss = EntRefToEntIndex(g_BossRef);
        return boss > 0 && IsValidEntity(boss);
    }
    return false;
}

// The escort's Courier while it walks, by the userid its escort_start trace
// named: the standing Engineers are RED bots too, and stay a moment after the
// Courier joins. 0 when no escort runs.
int FindCourier()
{
    if (!g_FollowCourier || g_CourierUserId == 0)
    {
        return 0;
    }
    int courier = GetClientOfUserId(g_CourierUserId);
    return courier > 0 && IsClientInGame(courier) && IsPlayerAlive(courier) ? courier : 0;
}

// How close a robot may come to the Courier before the merc takes it down.
// A Heavy's minigun and a Soldier's rockets hit from about this far.
#define COURIER_GUARD_RANGE 1200.0

// Real mercs fight for the Courier. The stand-in cannot aim, and robots run
// free for aot_selftest_watch seconds of every wave, so without this a lone
// Courier walks into them and the escort check measures where the robots
// happened to walk, not whether Renown's route, walk and delivery work.
void GuardCourier(int merc)
{
    int courier = FindCourier();
    // The Civilian cannot die, and its check needs the robots to reach it.
    if (courier == 0 || g_CivilianUp)
    {
        return;
    }
    float courierPos[3];
    GetClientAbsOrigin(courier, courierPos);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != 3 || !IsPlayerAlive(client))
        {
            continue;
        }
        float pos[3];
        GetClientAbsOrigin(client, pos);
        if (GetVectorDistance(pos, courierPos) <= COURIER_GUARD_RANGE)
        {
            SDKHooks_TakeDamage(client, merc, merc, 100000.0, DMG_GENERIC);
        }
    }
}

// A few seconds after a wave ends, when Renown has had its turn.
void QueueModesWaveCheck(const char[] waveCheck, int killed, int currency)
{
    if (!HasRenownTrace())
    {
        return;
    }
    DataPack pack = new DataPack();
    pack.WriteCell(g_WaveCheckSerial);
    pack.WriteString(waveCheck);
    pack.WriteCell(killed);
    pack.WriteCell(currency);
    CreateTimer(4.0, Timer_ModesWaveCheck, pack, TIMER_FLAG_NO_MAPCHANGE | TIMER_DATA_HNDL_CLOSE);
}

public Action Timer_ModesWaveCheck(Handle timer, DataPack pack)
{
    pack.Reset();
    if (pack.ReadCell() != g_WaveCheckSerial || !g_Running)
    {
        return Plugin_Stop;
    }
    char check[48];
    pack.ReadString(check, sizeof(check));
    int killed = pack.ReadCell();
    int currency = pack.ReadCell();
    // Read now, not when the wave ended: a Tank drops its cash as it ends.
    int gamePickups = g_GamePickups;
    int gameCredits = g_GameCredits;
    char name[64];

    FormatEx(name, sizeof(name), "%s renown", check);
    int cleared = TraceCount(g_TraceWave, "wave_clear");
    if (g_ClearedWaveHadStart && cleared > 0)
    {
        Result("PASS", name, "Renown saw the wave start and clear");
    }
    else
    {
        Result("FAIL", name, "Renown saw %s wave start and %d clears", g_ClearedWaveHadStart ? "the" : "no", cleared);
    }

    FormatEx(name, sizeof(name), "%s robots", check);
    int robots = TraceCount(g_TraceWave, "robot");
    if (killed == 0)
    {
        Result("WARN", name, "no robots were destroyed this wave");
    }
    else if (robots > 0)
    {
        Result("PASS", name, "Renown counted %d robots destroyed by the merc (%d killed)", robots, killed);
    }
    else
    {
        Result("FAIL", name, "%d robots killed by the merc, none counted by Renown", killed);
    }

    FormatEx(name, sizeof(name), "%s credits", check);
    int credits = TraceCount(g_TraceWave, "credits");
    int xp = TraceCount(g_TraceWave, "xp");
    int paid = GameCreditsPaid() - g_CreditsPaidAtStart;
    if (currency == 0)
    {
        Result("WARN", name, "no credits dropped this wave");
    }
    else if (credits > 0 && xp > 0)
    {
        Result("PASS", name, "%d credit pickups reached Renown (the game gave %d, %d credits) and %d XP payments were made", credits, gamePickups, gameCredits, xp);
    }
    else if (gamePickups == 0 && paid > 0)
    {
        // No pickup for Renown to count, but the merc has the money.
        Result("PASS", name, "TF2 itself paid the merc %d credits for %d packs (at rest in a spawn room or a death zone), none was left to pick up", paid, currency);
    }
    else if (gamePickups == 0)
    {
        // The stand-in never got a pack: the test's doing, or packs it
        // could not reach.
        int left;
        int entity = -1;
        while ((entity = FindEntityByClassname(entity, "item_currencypack_*")) != -1)
        {
            left++;
        }
        int merc = GetClientOfUserId(g_MercUserId);
        bool inGame = merc > 0 && IsClientInGame(merc);
        Result("FAIL", name, "%d credit packs dropped and the game gave the merc none (%d still on the floor; merc team %d alive %d)", currency, left, inGame ? GetClientTeam(merc) : -1, inGame && IsPlayerAlive(merc));
    }
    else
    {
        Result("FAIL", name, "the game gave the merc %d pickups worth %d credits: %d reached Renown, %d XP payments", gamePickups, gameCredits, credits, xp);
    }
    return Plugin_Stop;
}
