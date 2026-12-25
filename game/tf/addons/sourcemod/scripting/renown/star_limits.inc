#if defined _RENOWN_STAR_LIMITS_INCLUDED
    #endinput
#endif
#define _RENOWN_STAR_LIMITS_INCLUDED

// The star times the run timer's side panel shows (timer_panel.inc): the
// pars of wave_pars.inc, for the wave on the clock and for the whole
// mission. Included from wave_pars.inc.

void FillRenownStarLimits(int par, int limits[RENOWN_STAR_TIMES])
{
    for (int index = 0; index < RENOWN_STAR_TIMES; index++)
    {
        limits[index] = RenownStarTarget(par, 5 - index);
    }
}

// The squad a par is for now: the wave's average, or before it the mercs
// on RED.
int GetRenownStarLimitSquad(int state)
{
    return state == RENOWN_CLOCK_SETUP ? ClampRenownParSquad(CountRenownRedMercs()) : GetRenownWaveSquad();
}

bool IsRenownWaveSettled(int wave, int clockWave, int state)
{
    bool cleared = wave < clockWave || (wave == clockWave && (state == RENOWN_CLOCK_WON || state == RENOWN_CLOCK_FINISHED));
    return cleared && wave >= 1 && wave <= RENOWN_MAX_WAVE_RECORDS && g_WavePars[wave - 1] > 0;
}

// The star times of the wave on the clock, or false when it has none.
bool ReadRenownWaveStarLimits(int wave, int state, int limits[RENOWN_STAR_TIMES])
{
    char popfile[PLATFORM_MAX_PATH];
    if (wave < 1 || !RenownUsesStarTimes() || !ReadRenownMvmPopfile(popfile, sizeof(popfile)))
    {
        return false;
    }
    if (IsRenownWaveSettled(wave, wave, state))
    {
        FillRenownStarLimits(g_WavePars[wave - 1], limits);
        return true;
    }
    int first, count;
    int enemies = state == RENOWN_CLOCK_SETUP ? ReadRenownWaveEnemyCount() : g_WaveEnemies;
    if (enemies <= 0 && (!FindRenownParPopfile(popfile, first, count) || wave > count))
    {
        return false;
    }
    FillRenownStarLimits(RenownWavePar(popfile, wave, GetRenownStarLimitSquad(state), enemies), limits);
    return true;
}

// The star times of the mission: the pars its cleared waves got, and for
// the others the par for the squad of now. False for a popfile whose later
// waves are not known.
bool ReadRenownMissionStarLimits(int clockWave, int state, int limits[RENOWN_STAR_TIMES])
{
    char popfile[PLATFORM_MAX_PATH];
    int first, count;
    int total = ReadRenownMvmTotalWaves();
    if (!RenownUsesStarTimes() || !ReadRenownMvmPopfile(popfile, sizeof(popfile)) || !FindRenownParPopfile(popfile, first, count) || total < 1 || total > count)
    {
        return false;
    }
    int squad = GetRenownStarLimitSquad(state);
    int enemies = state == RENOWN_CLOCK_SETUP ? ReadRenownWaveEnemyCount() : g_WaveEnemies;
    int par = 0;
    for (int wave = GetRenownTimerStartWave(); wave <= total; wave++)
    {
        if (IsRenownWaveSettled(wave, clockWave, state))
        {
            par += g_WavePars[wave - 1];
        }
        else
        {
            par += RenownWavePar(popfile, wave, squad, wave == clockWave ? enemies : 0);
        }
    }
    FillRenownStarLimits(par, limits);
    return par > 0;
}
