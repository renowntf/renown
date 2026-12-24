#if defined _RENOWN_SELFTEST_WAVELIMIT_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_WAVELIMIT_INCLUDED

// AOT self-test: how long a wave may take before it counts as stuck.
// Included from renown_aot_selftest.sp.

// Time a wave gets past its own spawn schedule before it counts as stuck:
// the last squad still walks out and the test kills it.
#define WAVE_LIMIT_GRACE 120

// Seconds the running wave's popfile takes to send all its robots, as
// tools/wave-schedule.ts reads it (WaitBeforeStarting, WaitBetweenSpawns,
// WaitForAllSpawned and the rest); 0 for a popfile or wave it never saw.
int WaveSchedule()
{
    char popfile[PLATFORM_MAX_PATH];
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    if (resource != -1 && HasEntProp(resource, Prop_Send, "m_iszMvMPopfileName"))
    {
        GetEntPropString(resource, Prop_Send, "m_iszMvMPopfileName", popfile, sizeof(popfile));
    }
    if (popfile[0] == '\0')
    {
        strcopy(popfile, sizeof(popfile), g_Popfile);
    }
    int slash = FindCharInString(popfile, '/', true);
    if (slash != -1)
    {
        strcopy(popfile, sizeof(popfile), popfile[slash + 1]);
    }
    ReplaceString(popfile, sizeof(popfile), ".pop", "", false);
    int first, count;
    int wave = g_EventWave + 1;
    if (wave < 1)
    {
        return 0;
    }
    if (FindParPopfile(popfile, first, count))
    {
        return wave <= count ? g_RenownParWaves[first + wave - 1][0] : 0;
    }
    return AotWaveSchedule(popfile, wave);
}

// The same for an AOT mission, from the file tools/plugin-test-waves.ts writes
// for the run; 0 when it is not there or does not know the wave.
int AotWaveSchedule(const char[] popfile, int wave)
{
    static KeyValues schedules;
    if (schedules == null)
    {
        char path[PLATFORM_MAX_PATH];
        BuildPath(Path_SM, path, sizeof(path), "data/renown_test_wave_schedules.cfg");
        schedules = new KeyValues("WaveSchedules");
        schedules.ImportFromFile(path);
    }
    char key[8];
    IntToString(wave, key, sizeof(key));
    schedules.Rewind();
    return schedules.JumpToKey(popfile) ? schedules.GetNum(key) : 0;
}

// aot_selftest_wave_limit, or longer for a wave whose popfile alone spawns
// for longer: Bone Shaker's wave 6 sends Uber Medic squads for 330 s.
float StuckSeconds(int schedule)
{
    float limit = g_CvarWaveLimit.FloatValue;
    float needed = float(schedule + WAVE_LIMIT_GRACE);
    return schedule > 0 && needed > limit ? needed : limit;
}

// The popfile and its first wave's row in g_RenownParWaves (from
// renown/wave_pars.generated.inc), or false for a popfile the tool never saw.
bool FindParPopfile(const char[] popfile, int &first, int &count)
{
    for (int index = 0; index < RENOWN_PAR_POPFILES; index++)
    {
        if (StrEqual(popfile, g_RenownParPopfiles[index], false))
        {
            first = g_RenownParFirst[index];
            int next = index + 1 < RENOWN_PAR_POPFILES ? g_RenownParFirst[index + 1] : RENOWN_PAR_WAVES;
            count = next - first;
            return true;
        }
    }
    return false;
}
