#if defined _RENOWN_BOSSES_ARRIVAL_INCLUDED
    #endinput
#endif
#define _RENOWN_BOSSES_ARRIVAL_INCLUDED

// Halloween bosses: when a boss comes and where it lands.
// Included from bosses.inc.

// ---- When a boss comes ------------------------------------------------------

void OnRenownBossesWaveCleared(int wave)
{
    // A Gauntlet's bosses go by its wave number (OnRenownBossesWaveStarted).
    if (!IsRenownBossesActive() || IsRenownGauntletRun())
    {
        return;
    }
    // TF2 can send two wave-complete events for one wave.
    float now = GetGameTime();
    if (wave == g_BossCountedWave && now >= g_BossCountedAt && now - g_BossCountedAt < 5.0)
    {
        return;
    }
    g_BossCountedWave = wave;
    g_BossCountedAt = now;
    // The last wave of a Mission ends the run: nothing comes after it.
    if (g_Mode == Mode_Rift && wave >= GetRenownTotalWaves())
    {
        return;
    }
    if (g_BossPending || GetRenownBossEntity() != -1)
    {
        return;
    }
    g_BossWavesSince++;
    if (g_BossWavesSince >= GetRenownBossesEvery())
    {
        g_BossPending = true;
        RenownTrace("boss_pending", "after_wave=%d", wave);
        LogMessage("Renown: a Halloween boss comes with the next wave");
        RenownChatAll(IsRenownOneWaveRun() ? "A {value}Halloween boss{reset} is on its way" : "A {value}Halloween boss{reset} crashes the next wave");
    }
}

void OnRenownBossesWaveStarted()
{
    // A Gauntlet: every renown_gauntlet_boss_every-th wave, its retries too.
    if (IsRenownGauntletRun() && IsRenownBossesActive() && GetRenownBossEntity() == -1)
    {
        g_BossPending = IsRenownGauntletBossWave(GetRenownGauntletWave());
        if (g_BossPending)
        {
            RenownTrace("boss_pending", "gauntlet_wave=%d", GetRenownGauntletWave());
        }
    }
    if (!g_BossPending)
    {
        return;
    }
    if (!IsRenownBossesActive())
    {
        g_BossPending = false;
        return;
    }
    CreateTimer(GetConVarFloat(g_CvarBossesDelay), Timer_RenownBossArrive, g_BossSerial, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownBossArrive(Handle timer, any serial)
{
    if (serial != g_BossSerial || !g_BossPending || !g_RunActive || !IsRenownMvmWaveRunning() || GetRenownBossEntity() != -1)
    {
        return Plugin_Stop;
    }
    // Stays pending when no spot is found, and tries the next wave.
    if (SummonRenownBoss(PickRenownBossType()))
    {
        g_BossPending = false;
        g_BossWavesSince = 0;
    }
    return Plugin_Stop;
}

// Any boss but the last one.
int PickRenownBossType()
{
    int type = GetRandomInt(0, RENOWN_BOSS_COUNT - 1);
    if (type == g_BossLastType)
    {
        type = (type + GetRandomInt(1, RENOWN_BOSS_COUNT - 1)) % RENOWN_BOSS_COUNT;
    }
    return type;
}

// A spot the robots also arrive on, not too close to the mercs and not too
// far: they should see it coming, and reach it inside the time.
bool FindRenownBossOrigin(float origin[3])
{
    bool found = false;
    float bestScore = 0.0;
    for (int sample = 0; sample < RENOWN_BOSS_SAMPLES; sample++)
    {
        float candidate[3];
        if (!FindRandomThreatSpawnOrigin(candidate))
        {
            continue;
        }
        float distance = GetRenownNearestMercDistance(candidate);
        float score;
        if (distance < 0.0)
        {
            score = 100000.0;
        }
        else if (distance < RENOWN_BOSS_MIN_DISTANCE || distance > RENOWN_BOSS_MAX_DISTANCE)
        {
            // Allowed only when nothing better turns up.
            score = 50000.0 + FloatAbs(distance - RENOWN_BOSS_BEST_DISTANCE);
        }
        else
        {
            score = FloatAbs(distance - RENOWN_BOSS_BEST_DISTANCE);
        }
        if (!found || score < bestScore)
        {
            found = true;
            bestScore = score;
            origin = candidate;
        }
    }
    if (found)
    {
        return true;
    }
    // A map without checked nav spots: where a robot that is out in the field
    // stands now (out of its spawn room, on the ground, with the stuck
    // checks: spawn_spots.inc), at a fair distance from the mercs.
    ArrayList spots = new ArrayList(3);
    CollectRenownPlayerSpots(spots, view_as<TFTeam>(RenownRobotTeam()));
    for (int index = 0; index < spots.Length; index++)
    {
        float candidate[3];
        spots.GetArray(index, candidate, 3);
        float distance = GetRenownNearestMercDistance(candidate);
        if (distance >= 0.0 && (distance < RENOWN_BOSS_MIN_DISTANCE || distance > RENOWN_BOSS_MAX_DISTANCE))
        {
            continue;
        }
        float score = distance < 0.0 ? 0.0 : FloatAbs(distance - RENOWN_BOSS_BEST_DISTANCE);
        if (!found || score < bestScore)
        {
            found = true;
            bestScore = score;
            origin = candidate;
        }
    }
    delete spots;
    return found;
}
