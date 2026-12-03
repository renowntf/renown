#if defined _RENOWN_WAVE_CLASSES_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_CLASSES_INCLUDED

// The class each merc cleared each wave as, for class clears: the API pays a
// wave and a mission once more for every class a merc clears it as
// (game-data class-clears.ts). Included from wave_credit.inc, which calls
// these where it credits, keeps and gives back waves. A class is only read
// for a wave the merc has the credit of; 0 is no class known.

int g_WaveClass[MAXPLAYERS + 1][RENOWN_MAX_WAVE_RECORDS];
// The classes of mercs who left during the run, by SteamID64, beside
// g_WaveCreditAway.
StringMap g_WaveClassAway;

#if defined RENOWN_TESTS
// A test's stand-in mercs have no TF2 class: it gives them one here.
int g_WaveClassTestClass[MAXPLAYERS + 1];
#endif

void InitRenownWaveClasses()
{
    g_WaveClassAway = new StringMap();
}

void ClearRenownWaveClasses(int client)
{
    for (int wave = 0; wave < RENOWN_MAX_WAVE_RECORDS; wave++)
    {
        g_WaveClass[client][wave] = 0;
    }
}

// A new run: nobody has a class for any wave.
void ResetRenownWaveClasses()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ClearRenownWaveClasses(client);
    }
    if (g_WaveClassAway != null)
    {
        g_WaveClassAway.Clear();
    }
}

// The merc's TF2 class index (1 to 9), or 0 without one.
int GetRenownWaveClassIndex(int client)
{
#if defined RENOWN_TESTS
    if (g_WaveCreditTesting)
    {
        return g_WaveClassTestClass[client];
    }
#endif
    if (!IsClientInGame(client))
    {
        return 0;
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    return classIndex >= 1 && classIndex <= 9 ? classIndex : 0;
}

// The merc just got the wave's credit: the class they cleared it as.
void RecordRenownWaveClass(int client, int wave)
{
    if (IsRenownWaveCreditWave(wave))
    {
        g_WaveClass[client][wave - 1] = GetRenownWaveClassIndex(client);
    }
}

void SaveRenownWaveClasses(int client, const char[] key)
{
    if (key[0] != '\0' && g_WaveClassAway != null)
    {
        g_WaveClassAway.SetArray(key, g_WaveClass[client], RENOWN_MAX_WAVE_RECORDS);
    }
}

// Gives a returning merc the classes of the waves `saved` holds the credit
// of; the waves they cleared in this slot keep theirs.
void RestoreRenownWaveClasses(int client, const char[] key, const int[] saved)
{
    int classes[RENOWN_MAX_WAVE_RECORDS];
    if (g_WaveClassAway == null || !g_WaveClassAway.GetArray(key, classes, sizeof(classes)))
    {
        return;
    }
    for (int bit = 0; bit < RENOWN_MAX_WAVE_RECORDS; bit++)
    {
        if ((saved[bit / 32] & (1 << (bit % 32))) != 0)
        {
            g_WaveClass[client][bit] = classes[bit];
        }
    }
    g_WaveClassAway.Remove(key);
}

#if defined _ripext_included_
// "waveClasses": the class of each wave in "wavesCompleted", in the same
// order, null where it is not known. Call it with the same waves.
void AddRenownWaveClassesReport(int client, JSONObject run, int last)
{
    JSONArray classes = new JSONArray();
    for (int wave = 1; wave <= last; wave++)
    {
        if (!RenownMercClearedWave(client, wave))
        {
            continue;
        }
        int classIndex = g_WaveClass[client][wave - 1];
        if (classIndex >= 1 && classIndex <= 9)
        {
            classes.PushString(g_RenownClassIds[classIndex]);
        }
        else
        {
            classes.PushNull();
        }
    }
    run.Set("waveClasses", classes);
    delete classes;
}
#endif
